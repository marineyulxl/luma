from io import BytesIO
from pathlib import Path
from uuid import uuid4

from fastapi.testclient import TestClient
from PIL import Image
from pytest import MonkeyPatch

from app.core.config import settings

API = settings.API_V1_STR


def png_bytes(color: str) -> bytes:
    with Image.new("RGB", (8, 8), color) as image, BytesIO() as buffer:
        image.save(buffer, format="PNG")
        return buffer.getvalue()


def test_private_image_icon_lifecycle(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
    tmp_path: Path,
    monkeypatch: MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "ATTACHMENT_STORAGE_DIR", tmp_path)
    headers = superuser_token_headers
    images_url = f"{API}/attachments"
    request_id = str(uuid4())
    data = png_bytes("purple")

    for content, status in ((b"<svg></svg>", 415), (b"x" * (5 * 1024**2 + 1), 413)):
        rejected = client.post(
            images_url,
            headers=headers,
            data={"request_id": request_id},
            files={"file": ("icon.png", content, "image/png")},
        )
        assert rejected.status_code == status
    assert not list(tmp_path.iterdir())

    response = client.post(
        images_url,
        headers=headers,
        data={"request_id": request_id},
        files={"file": ("icon.jpg", data, "application/octet-stream")},
    )
    assert response.status_code == 201, response.text
    image = response.json()
    assert image["mime_type"] == "image/png"
    assert image["status"] == "ready"
    assert "storage_key" not in image
    files = list(tmp_path.iterdir())
    assert len(files) == 1
    files[0].unlink()

    replay = client.post(
        images_url,
        headers=headers,
        data={"request_id": request_id},
        files={"file": ("icon.jpg", data, "application/octet-stream")},
    )
    assert replay.status_code == 200
    assert replay.json() == image
    assert files[0].read_bytes() == data
    conflict = client.post(
        images_url,
        headers=headers,
        data={"request_id": request_id},
        files={"file": ("icon.png", png_bytes("green"), "image/png")},
    )
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "idempotency_conflict"

    attachment_url = f"{images_url}/{image['id']}"
    download_url = f"{attachment_url}/download"
    download = client.get(download_url, headers=headers)
    assert download.status_code == 200
    assert download.content == data
    assert download.headers["content-type"] == "image/png"
    assert client.get(download_url).status_code == 401
    assert (
        client.get(download_url, headers=normal_user_token_headers).status_code == 404
    )
    assert (
        client.delete(attachment_url, headers=normal_user_token_headers).status_code
        == 404
    )

    icon = {"kind": "image", "attachment_id": image["id"]}
    payload = {"name": str(uuid4()), "request_id": str(uuid4()), "icon": icon}
    assert (
        client.post(
            f"{API}/spaces", headers=normal_user_token_headers, json=payload
        ).status_code
        == 409
    )
    created = client.post(f"{API}/spaces", headers=headers, json=payload)
    assert created.status_code == 201, created.text
    space = created.json()
    space_url = f"{API}/spaces/{space['id']}"
    assert client.get(space_url, headers=headers).json()["icon"] == icon
    category = client.post(
        f"{space_url}/categories",
        headers=headers,
        json={**payload, "request_id": str(uuid4())},
    )
    assert category.status_code == 201, category.text
    category_detail = category.json()
    category_url = f"{API}/categories/{category_detail['id']}"
    assert client.get(category_url, headers=headers).json()["icon"] == icon
    blocked = client.delete(attachment_url, headers=headers)
    assert blocked.status_code == 409
    assert blocked.json()["code"] == "reference_conflict"
    assert files[0].exists()

    clear = client.patch(
        space_url,
        headers=headers,
        json={"icon": None, "expected_updated_at": space["updated_at"]},
    )
    assert clear.status_code == 200
    assert client.delete(attachment_url, headers=headers).status_code == 409
    clear_category = client.patch(
        category_url,
        headers=headers,
        json={"icon": None, "expected_updated_at": category_detail["updated_at"]},
    )
    assert clear_category.status_code == 200
    assert client.delete(attachment_url, headers=headers).status_code == 204
    assert client.get(download_url, headers=headers).status_code == 404
    assert not list(tmp_path.iterdir())
