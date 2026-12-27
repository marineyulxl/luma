from io import BytesIO
from uuid import uuid4

import pytest
from PIL import Image

from app.core.config import settings

BASE = "/api/v1/contents"
TRASH = "/api/v1/trash"


def create(client, h, **fields):
    response = client.post(
        BASE,
        headers=h,
        json={"request_id": str(uuid4()), "title": str(uuid4()), **fields},
    )
    assert response.status_code == 201, response.text
    return response.json()["id"]


def test_versioned_trash_is_private_and_reversible(
    client, superuser_token_headers, normal_user_token_headers
):
    h = superuser_token_headers
    other = normal_user_token_headers
    note = create(client, h)
    live = f"{BASE}/{note}"
    gone = f"{TRASH}/{note}"
    assert client.delete(gone + "?expected_version=1", headers=h).status_code == 404
    assert client.delete(live + "?expected_version=1", headers=other).status_code == 404
    assert client.delete(live + "?expected_version=2", headers=h).status_code == 409
    assert client.delete(live + "?expected_version=1", headers=h).status_code == 204
    assert client.get(live, headers=h).status_code == 404
    assert client.get(gone, headers=other).status_code == 404
    assert client.get(gone, headers=h).json()["version"] == 2
    assert client.delete(gone + "?expected_version=2", headers=other).status_code == 404
    assert (
        client.post(
            gone + "/restore", headers=other, json={"expected_version": 2}
        ).status_code
        == 404
    )
    assert (
        client.post(
            gone + "/restore", headers=h, json={"expected_version": 1}
        ).status_code
        == 409
    )
    assert client.delete(gone + "?expected_version=1", headers=h).status_code == 409
    assert note not in [
        n["id"] for n in client.get(BASE + "/outline", headers=h).json()["notes"]
    ]
    assert note not in [
        n["content"]["id"] for n in client.get(TRASH, headers=other).json()["items"]
    ]
    result = client.post(gone + "/restore", headers=h, json={"expected_version": 2})
    assert result.status_code == 200, result.text
    assert result.json()["publication_status"] == "draft"
    assert client.get(live, headers=h).json()["version"] == 3
    assert client.get(gone, headers=h).status_code == 404
    assert client.delete(live + "?expected_version=1", headers=h).status_code == 409


def test_child_survives_parent_trash_and_purge(client, superuser_token_headers):
    h = superuser_token_headers
    sid = client.post(
        "/api/v1/folders",
        headers=h,
        json={"name": str(uuid4()), "request_id": str(uuid4())},
    ).json()["id"]
    root = create(client, h, folder_id=sid)
    parent = create(client, h, folder_id=sid, parent_note_id=root)
    child = create(client, h, folder_id=sid, parent_note_id=parent)
    hidden = create(client, h, folder_id=sid, parent_note_id=parent)
    for note in (hidden, parent):
        assert (
            client.delete(f"{BASE}/{note}?expected_version=1", headers=h).status_code
            == 204
        )
    page = client.get(TRASH + "?limit=1", headers=h).json()
    assert page["items"][0]["content"]["id"] == parent
    second = client.get(
        TRASH, headers=h, params={"cursor": page["next_cursor"], "limit": 1}
    ).json()
    assert second["items"][0]["content"]["id"] == hidden
    active = client.get(f"{BASE}/{child}", headers=h).json()
    assert active["parent_note_id"] == root and active["location_version"] == 2
    assert (
        client.delete(f"{TRASH}/{parent}?expected_version=2", headers=h).status_code
        == 204
    )
    assert client.get(f"{TRASH}/{parent}", headers=h).status_code == 404
    restored = client.post(
        f"{TRASH}/{hidden}/restore", headers=h, json={"expected_version": 2}
    ).json()["content"]
    assert restored["parent_note_id"] is None and restored["folder_id"] == sid


@pytest.mark.parametrize("used_as_icon", [True, False])
def test_purge_only_removes_unshared_images(
    client, superuser_token_headers, monkeypatch, tmp_path, used_as_icon
):
    h = superuser_token_headers
    monkeypatch.setattr(settings, "ATTACHMENT_STORAGE_DIR", tmp_path)
    image = BytesIO()
    Image.new("RGB", (2, 2)).save(image, "PNG")
    upload = client.post(
        "/api/v1/attachments",
        headers=h,
        files={"file": ("picture.png", image.getvalue(), "image/png")},
        data={"request_id": str(uuid4())},
    )
    image_id = upload.json()["id"]
    body = {"content": [{"type": "image", "attrs": {"attachment_id": image_id}}]}
    if used_as_icon:
        root_folder = client.post(
            "/api/v1/folders",
            headers=h,
            json={
                "name": str(uuid4()),
                "request_id": str(uuid4()),
                "icon": {"kind": "image", "attachment_id": image_id},
            },
        )
        assert root_folder.status_code == 201, root_folder.text
    first = create(client, h, body=body)
    second = create(client, h, body=body)
    for note in (first, second):
        assert (
            client.delete(f"{BASE}/{note}?expected_version=1", headers=h).status_code
            == 204
        )
        assert (
            client.get(
                f"/api/v1/attachments/{image_id}/download", headers=h
            ).status_code
            == 200
        )
        assert (
            client.delete(f"{TRASH}/{note}?expected_version=2", headers=h).status_code
            == 204
        )
    assert client.get(
        f"/api/v1/attachments/{image_id}/download", headers=h
    ).status_code == (200 if used_as_icon else 404)
    assert any(tmp_path.iterdir()) == used_as_icon


def test_restore_with_trashed_parent_preserves_directory(
    client, superuser_token_headers
):
    h = superuser_token_headers
    parent = create(client, h)
    child = create(client, h, parent_note_id=parent)
    for note in (child, parent):
        assert (
            client.delete(f"{BASE}/{note}?expected_version=1", headers=h).status_code
            == 204
        )
    result = client.post(
        f"{TRASH}/{child}/restore", headers=h, json={"expected_version": 2}
    )
    assert result.status_code == 200, result.text
    assert result.json()["location_changed"]
    assert result.json()["content"]["parent_note_id"] is None
    assert client.get(f"{BASE}/{parent}", headers=h).status_code == 404
