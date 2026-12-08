from uuid import uuid4

from fastapi.testclient import TestClient
from httpx import Response

from app.core.config import settings

SPACES = f"{settings.API_V1_STR}/spaces"
CATEGORIES = f"{settings.API_V1_STR}/categories"


def test_reorder_spaces_rejects_stale_and_foreign_orders(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
) -> None:
    headers = superuser_token_headers
    for _ in range(2):
        created = client.post(
            SPACES,
            headers=headers,
            json={"request_id": str(uuid4()), "name": str(uuid4())},
        )
        assert created.status_code == 201

    original = client.get(SPACES, headers=headers).json()["items"]
    expected = [space["id"] for space in original]
    ordered = [*expected[:-2], expected[-1], expected[-2]]
    body = {"expected_order": expected, "ordered_ids": ordered}

    response = client.put(f"{SPACES}/order", headers=headers, json=body)
    assert response.status_code == 204, response.text
    assert not response.content
    current = client.get(SPACES, headers=headers).json()["items"]
    assert [space["id"] for space in current] == ordered
    assert current[-1]["updated_at"] != original[-2]["updated_at"]

    for request_headers in (headers, normal_user_token_headers):
        conflict = client.put(f"{SPACES}/order", headers=request_headers, json=body)
        assert conflict.status_code == 409
        assert conflict.json()["code"] == "order_conflict"
    assert client.get(SPACES, headers=headers).json()["items"] == current

    for space in current[-2:]:
        response = client.delete(
            f"{SPACES}/{space['id']}",
            headers=headers,
            params={"expected_updated_at": space["updated_at"]},
        )
        assert response.status_code == 204


def test_move_category_checks_tree_order_and_version(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
) -> None:
    headers = superuser_token_headers

    def create_space() -> str:
        response = client.post(
            SPACES,
            headers=headers,
            json={"name": str(uuid4()), "request_id": str(uuid4())},
        )
        assert response.status_code == 201, response.text
        return str(response.json()["id"])

    def create_category(space_id: str, name: str, parent_id: str | None = None) -> str:
        response = client.post(
            f"{SPACES}/{space_id}/categories",
            headers=headers,
            json={"name": name, "parent_id": parent_id, "request_id": str(uuid4())},
        )
        assert response.status_code == 201, response.text
        return str(response.json()["id"])

    space = create_space()
    parent = create_category(space, "Parent")
    moving = create_category(space, "Moving")
    root_sibling = create_category(space, "Root sibling")
    target_sibling = create_category(space, "Target sibling", parent)
    descendant = create_category(space, "Descendant", moving)
    foreign_parent = create_category(create_space(), "Other space")
    url = f"{CATEGORIES}/{moving}"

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
    assert client.get(url, headers=headers).json()["parent_id"] is None

    response = move(parent, [target_sibling], sort_order=0)
    assert response.status_code == 200, response.text
    moved = response.json()
    assert moved["parent_id"] == parent
    assert moved["sort_order"] == 0
    assert (
        client.get(f"{CATEGORIES}/{target_sibling}", headers=headers).json()[
            "sort_order"
        ]
        == 1
    )
    assert (
        client.get(f"{CATEGORIES}/{root_sibling}", headers=headers).json()["sort_order"]
        == 1
    )
    assert (
        client.get(f"{CATEGORIES}/{descendant}", headers=headers).json()["parent_id"]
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
    appended = move(None, [parent, root_sibling])
    assert appended.status_code == 200
    assert appended.json()["parent_id"] is None
    assert appended.json()["sort_order"] == 2


def test_directory_lifecycle(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
) -> None:
    headers = superuser_token_headers
    body = {"request_id": str(uuid4()), "name": f"Work-{uuid4()}"}
    created = client.post(SPACES, headers=headers, json=body)
    assert created.status_code == 201, created.text
    space = created.json()
    url = f"{SPACES}/{space['id']}"

    replay = client.post(SPACES, headers=headers, json=body)
    assert replay.status_code == 200
    assert replay.json()["id"] == space["id"]
    conflict = client.post(SPACES, headers=headers, json={**body, "name": "Different"})
    assert conflict.status_code == 409
    assert conflict.json()["code"] == "idempotency_conflict"
    duplicate = client.post(
        SPACES,
        headers=headers,
        json={"request_id": str(uuid4()), "name": body["name"].upper()},
    )
    assert duplicate.status_code == 409
    assert duplicate.json()["code"] == "name_conflict"
    assert client.get(url, headers=normal_user_token_headers).status_code == 404

    category = client.post(
        f"{url}/categories",
        headers=headers,
        json={"request_id": str(uuid4()), "name": "Parent"},
    )
    assert category.status_code == 201
    parent = category.json()
    category = client.post(
        f"{url}/categories",
        headers=headers,
        json={"request_id": str(uuid4()), "name": "Child", "parent_id": parent["id"]},
    )
    assert category.status_code == 201
    child = category.json()
    page = client.get(f"{url}/categories", headers=headers, params={"limit": 1}).json()
    next_page = client.get(
        f"{url}/categories",
        headers=headers,
        params={"cursor": page["next_cursor"]},
    ).json()
    assert {page["items"][0]["id"], next_page["items"][0]["id"]} == {
        parent["id"],
        child["id"],
    }
    assert client.get(url, headers=headers).json()["category_count"] == 2

    parent_url = f"{CATEGORIES}/{parent['id']}"
    child_url = f"{CATEGORIES}/{child['id']}"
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

    for target_url, directory in ((url, space), (parent_url, parent)):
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
        (url, space),
    ):
        deleted = client.delete(
            target_url,
            headers=headers,
            params={"expected_updated_at": directory["updated_at"]},
        )
        assert deleted.status_code == 204
