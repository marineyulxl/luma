from uuid import uuid4

from fastapi.testclient import TestClient
from httpx import Response

from app.core.config import settings

FOLDERS = f"{settings.API_V1_STR}/folders"


def test_move_folder_checks_tree_order_and_version(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
) -> None:
    headers = superuser_token_headers

    def create(
        name: str, parent: str | None = None, auth: dict[str, str] = headers
    ) -> str:
        response = client.post(
            FOLDERS,
            headers=auth,
            json={"name": name, "parent_id": parent, "request_id": str(uuid4())},
        )
        assert response.status_code == 201, response.text
        return str(response.json()["id"])

    root = create(str(uuid4()))
    parent = create("Parent", root)
    moving = create("Moving", root)
    root_sibling = create("Root sibling", root)
    target_sibling = create("Target sibling", parent)
    descendant = create("Descendant", moving)
    foreign_parent = create(str(uuid4()), auth=normal_user_token_headers)
    url = f"{FOLDERS}/{moving}"

    def move(parent_id: str | None, expected: list[str], **fields: object) -> Response:
        current = client.get(url, headers=headers).json()
        response: Response = client.patch(
            url,
            headers=headers,
            json={
                "parent_id": parent_id,
                "expected_target_order": expected,
                "expected_updated_at": current["updated_at"],
                **fields,
            },
        )
        return response

    for invalid in (moving, descendant):
        assert move(invalid, []).status_code == 422
    assert move(foreign_parent, []).json()["code"] == "reference_conflict"
    assert move(parent, []).json()["code"] == "order_conflict"
    duplicate = move(parent, [target_sibling], name="Target sibling")
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "name_conflict"
    assert client.get(url, headers=headers).json()["parent_id"] == root

    response = move(parent, [target_sibling], sort_order=0)
    assert response.status_code == 200, response.text
    moved = response.json()
    assert moved["parent_id"] == parent
    assert moved["sort_order"] == 0
    assert (
        client.get(f"{FOLDERS}/{target_sibling}", headers=headers).json()["sort_order"]
        == 1
    )
    assert (
        client.get(f"{FOLDERS}/{root_sibling}", headers=headers).json()["sort_order"]
        == 1
    )
    assert (
        client.get(f"{FOLDERS}/{descendant}", headers=headers).json()["parent_id"]
        == moving
    )

    patch = {
        "expected_updated_at": moved["updated_at"],
        "sort_order": 1,
        "expected_target_order": [target_sibling],
    }
    assert (
        client.patch(url, headers=normal_user_token_headers, json=patch).status_code
        == 404
    )
    reordered = client.patch(url, headers=headers, json=patch)
    assert reordered.status_code == 200
    assert reordered.json()["sort_order"] == 1
    assert (
        client.patch(url, headers=headers, json=patch).json()["code"]
        == "timestamp_conflict"
    )
    appended = move(root, [parent, root_sibling])
    assert appended.status_code == 200
    assert appended.json()["parent_id"] == root
    assert appended.json()["sort_order"] == 2
    other = create(str(uuid4()))
    assert move(other, []).status_code == 200
    roots = [
        item["id"]
        for item in client.get(FOLDERS, headers=headers, params={"limit": 100}).json()[
            "items"
        ]
        if item["parent_id"] is None
    ]
    assert move(None, roots[:-1]).status_code == 409
    assert move(None, roots, sort_order=0).status_code == 200
    assert move(None, roots, sort_order=len(roots)).status_code == 200
    assert (
        client.get(f"{FOLDERS}/{descendant}", headers=headers).json()["parent_id"]
        == moving
    )


def test_directory_lifecycle(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
) -> None:
    headers = superuser_token_headers
    body = {"request_id": str(uuid4()), "name": f"Work-{uuid4()}"}
    created = client.post(FOLDERS, headers=headers, json=body)
    assert created.status_code == 201, created.text
    root = created.json()
    url = f"{FOLDERS}/{root['id']}"

    replay = client.post(FOLDERS, headers=headers, json=body)
    assert replay.status_code == 200
    assert replay.json()["id"] == root["id"]
    conflict = client.post(FOLDERS, headers=headers, json={**body, "name": "Different"})
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "idempotency_conflict"
    duplicate = client.post(
        FOLDERS,
        headers=headers,
        json={"request_id": str(uuid4()), "name": body["name"].upper()},
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "name_conflict"
    assert client.get(url, headers=normal_user_token_headers).status_code == 404

    result = client.post(
        FOLDERS,
        headers=headers,
        json={"request_id": str(uuid4()), "name": "Parent", "parent_id": root["id"]},
    )
    assert result.status_code == 201
    parent = result.json()
    result = client.post(
        FOLDERS,
        headers=headers,
        json={"request_id": str(uuid4()), "name": "Child", "parent_id": parent["id"]},
    )
    assert result.status_code == 201
    child = result.json()
    page = client.get(FOLDERS, headers=headers, params={"limit": 1}).json()
    next_page = client.get(
        FOLDERS,
        headers=headers,
        params={"cursor": page["next_cursor"]},
    ).json()
    ids = [item["id"] for item in page["items"] + next_page["items"]]
    assert len(set(ids)) == len(ids)
    assert {parent["id"], child["id"], root["id"]} <= set(ids)

    parent_url = f"{FOLDERS}/{parent['id']}"
    child_url = f"{FOLDERS}/{child['id']}"
    patch = {
        "name": "Renamed",
        "icon": {"kind": "emoji", "value": "📚"},
        "expected_updated_at": child["updated_at"],
    }
    response = client.patch(child_url, headers=headers, json=patch)
    assert response.status_code == 200
    updated = response.json()
    assert client.get(child_url, headers=headers).json()["icon"] == patch["icon"]
    stale = client.patch(child_url, headers=headers, json=patch)
    assert stale.status_code == 409
    assert stale.json()["current_updated_at"] == updated["updated_at"]

    for target_url, directory in ((url, root), (parent_url, parent)):
        blocked = client.delete(
            target_url,
            headers=headers,
            params={"expected_updated_at": directory["updated_at"]},
        )
        assert blocked.status_code == 409
        assert blocked.json()["code"] == "directory_not_empty"
    for target_url, directory in (
        (child_url, updated),
        (parent_url, parent),
        (url, root),
    ):
        deleted = client.delete(
            target_url,
            headers=headers,
            params={"expected_updated_at": directory["updated_at"]},
        )
        assert deleted.status_code == 204
