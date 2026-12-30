from io import BytesIO
from uuid import uuid4

import pytest
from PIL import Image

from app.core.config import settings


@pytest.mark.parametrize("inline", [False, True])
def test_note_image_reference_is_private_and_retained_for_history(
    client,
    superuser_token_headers,
    normal_user_token_headers,
    monkeypatch,
    tmp_path,
    inline,
):
    monkeypatch.setattr(settings, "ATTACHMENT_STORAGE_DIR", tmp_path)
    image = BytesIO()
    Image.new("RGB", (2, 2)).save(image, "PNG")
    uploaded = client.post(
        "/api/v1/attachments",
        headers=superuser_token_headers,
        files={"file": ("note.png", image.getvalue(), "image/png")},
        data={"request_id": str(uuid4())},
    )
    assert uploaded.status_code == 201, uploaded.text
    attachment_id = uploaded.json()["id"]
    attrs = {"attachment_id": attachment_id}
    node = {"type": "inlineImage" if inline else "image", "attrs": attrs}
    block = {"type": "paragraph", "content": [node, node]} if inline else node
    payload = {"request_id": str(uuid4()), "body": {"content": [block]}}
    foreign = client.post(
        "/api/v1/contents", headers=normal_user_token_headers, json=payload
    )
    assert foreign.status_code == 404, foreign.text
    saved = client.post(
        "/api/v1/contents", headers=superuser_token_headers, json=payload
    )
    assert saved.status_code == 201, saved.text
    note = saved.json()
    assert note["attachment_ids"] == [attachment_id]
    root_folder = client.post(
        "/api/v1/folders",
        headers=superuser_token_headers,
        json={"name": str(uuid4()), "request_id": str(uuid4())},
    ).json()
    moved = client.patch(
        f"/api/v1/contents/{note['id']}/location",
        headers=superuser_token_headers,
        json={
            "folder_id": root_folder["id"],
            "parent_note_id": None,
            "expected_location_version": note["location_version"],
        },
    )
    assert moved.status_code == 200
    reopened = client.get(
        f"/api/v1/contents/{note['id']}", headers=superuser_token_headers
    )
    assert reopened.json() == {
        **note,
        "folder_id": root_folder["id"],
        "location_version": 2,
    }
    attachment_url = f"/api/v1/attachments/{attachment_id}"
    assert (
        client.delete(attachment_url, headers=superuser_token_headers).status_code
        == 409
    )
    updated = client.patch(
        f"/api/v1/contents/{note['id']}",
        headers=superuser_token_headers,
        json={
            "title": "Updated",
            "body": {"type": "doc", "content": [{"type": "paragraph"}]},
            "expected_version": note["version"],
        },
    )
    assert updated.status_code == 200, updated.text
    assert updated.json()["attachment_ids"] == []
    assert (
        client.delete(attachment_url, headers=superuser_token_headers).status_code
        == 409
    )
    restored = client.post(
        f"/api/v1/contents/{note['id']}/history/1/restore",
        headers=superuser_token_headers,
        json={"expected_version": 2},
    )
    assert restored.json()["attachment_ids"] == [attachment_id]
    assert restored.json()["body"] == note["body"]


def test_save_reopen(client, superuser_token_headers, normal_user_token_headers):
    h = superuser_token_headers
    payload = {
        "request_id": str(uuid4()),
        "title": "Test",
        "body": {
            "type": "doc",
            "content": [
                {
                    "type": "paragraph",
                    "content": [
                        {"type": "text", "text": "bold", "marks": [{"type": "bold"}]}
                    ],
                }
            ],
        },
    }
    response = client.post("/api/v1/contents", headers=h, json=payload)
    assert response.status_code == 201, response.text
    note = response.json()
    assert note["body"] == payload["body"]
    assert client.get(f"/api/v1/contents/{note['id']}", headers=h).json() == note
    assert (
        client.get(
            f"/api/v1/contents/{note['id']}", headers=normal_user_token_headers
        ).status_code
        == 404
    )


def test_directory_scope(client, superuser_token_headers, normal_user_token_headers):
    h = superuser_token_headers

    def make_folder():
        return client.post(
            "/api/v1/folders",
            headers=h,
            json={"request_id": str(uuid4()), "name": str(uuid4())},
        ).json()["id"]

    sid = make_folder()
    cid = client.post(
        "/api/v1/folders",
        headers=h,
        json={"parent_id": sid, "request_id": str(uuid4()), "name": str(uuid4())},
    ).json()["id"]
    body = {
        "type": "doc",
        "content": [
            {
                "type": "heading",
                "attrs": {"level": 2},
                "content": [{"type": "text", "text": "Section"}],
            },
            {
                "type": "bulletList",
                "content": [
                    {
                        "type": "listItem",
                        "content": [
                            {
                                "type": "paragraph",
                                "content": [
                                    {
                                        "type": "text",
                                        "text": "Item",
                                        "marks": [{"type": "bold"}],
                                    }
                                ],
                            }
                        ],
                    }
                ],
            },
        ],
    }
    payload = {
        "request_id": str(uuid4()),
        "title": "Title",
        "body": body,
        "folder_id": cid,
    }
    saved = client.post("/api/v1/contents", headers=h, json=payload)
    assert saved.status_code == 201, saved.text
    note = saved.json()
    assert note["body"] == body and note["folder_id"] == cid
    assert (
        client.post("/api/v1/contents", headers=h, json=payload).json()["id"]
        == note["id"]
    )
    assert client.get(f"/api/v1/contents/{note['id']}", headers=h).json() == note
    assert note["id"] in [
        n["id"]
        for n in client.get(
            "/api/v1/contents", headers=h, params={"folder_id": cid}
        ).json()["items"]
    ]
    assert note["id"] not in [
        n["id"]
        for n in client.get(
            "/api/v1/contents", headers=h, params={"folder_id": sid}
        ).json()["items"]
    ]
    assert (
        client.post(
            "/api/v1/contents", headers=normal_user_token_headers, json=payload
        ).status_code
        == 404
    )
    payload.update(request_id=str(uuid4()), folder_id=str(uuid4()))
    assert client.post("/api/v1/contents", headers=h, json=payload).status_code == 404


def test_list_only_reads_summary(client, superuser_token_headers, database_engine):
    from sqlalchemy import event

    statements = []

    def capture(_conn, _cursor, statement, _parameters, _context, _executemany):
        statements.append(statement.lower())

    event.listen(database_engine, "before_cursor_execute", capture)
    try:
        response = client.get(
            "/api/v1/contents?limit=1", headers=superuser_token_headers
        )
    finally:
        event.remove(database_engine, "before_cursor_execute", capture)
    assert response.status_code == 200
    assert response.json()["items"]
    assert "body" not in response.json()["items"][0]
    assert not any("content_bodies" in sql for sql in statements)
    assert sum("from contents" in sql for sql in statements) == 1


def test_update_version_and_owner(
    client, superuser_token_headers, normal_user_token_headers
):
    h = superuser_token_headers
    created = client.post(
        "/api/v1/contents",
        headers=h,
        json={"request_id": str(uuid4()), "title": "Title"},
    ).json()
    path = f"/api/v1/contents/{created['id']}"
    payload = {
        "title": "Updated",
        "body": {"type": "doc", "content": []},
        "expected_version": 1,
    }
    assert (
        client.patch(path, headers=normal_user_token_headers, json=payload).status_code
        == 404
    )
    updated = client.patch(path, headers=h, json=payload)
    assert updated.status_code == 200, updated.text
    assert updated.json()["version"] == 2
    assert client.get(path, headers=h).json()["title"] == "Updated"
    assert client.patch(path, headers=h, json=payload).status_code == 409


def test_list_preview_is_opt_in_and_private(
    client, superuser_token_headers, normal_user_token_headers
):
    title = str(uuid4())
    text = "预览" * 100
    result = client.post(
        "/api/v1/contents",
        headers=superuser_token_headers,
        json={
            "request_id": str(uuid4()),
            "title": title,
            "body": {
                "type": "doc",
                "content": [
                    {"type": "paragraph", "content": [{"type": "text", "text": text}]}
                ],
            },
        },
    )
    assert result.status_code == 201
    path = f"/api/v1/contents?title={title}"
    item = client.get(path, headers=superuser_token_headers).json()["items"][0]
    assert "preview" not in item
    path += "&include_preview=true"
    item = client.get(path, headers=superuser_token_headers).json()["items"][0]
    assert item["preview"] == text[:120]
    assert "body" not in item
    assert client.get(path, headers=normal_user_token_headers).json()["items"] == []
