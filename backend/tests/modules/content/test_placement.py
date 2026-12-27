from uuid import uuid4

BASE = "/api/v1/contents"


def location(folder=None, parent=None):
    return {"folder_id": folder, "parent_note_id": parent}


def create(client, headers, **fields):
    data = {"request_id": str(uuid4()), "title": str(uuid4()), **fields}
    response = client.post(BASE, headers=headers, json=data)
    assert response.status_code == 201, response.text
    return response.json()


def make_folder(client, headers):
    return client.post(
        "/api/v1/folders",
        headers=headers,
        json={"request_id": str(uuid4()), "name": str(uuid4())},
    ).json()["id"]


def move(client, headers, note, target):
    return client.patch(
        f"{BASE}/{note['id']}/location",
        headers=headers,
        json={"expected_location_version": note["location_version"], **target},
    )


def test_subtree_move_is_atomic_and_independent_of_text(
    client, superuser_token_headers
):
    h = superuser_token_headers
    a, b = make_folder(client, h), make_folder(client, h)
    nested = client.post(
        "/api/v1/folders",
        headers=h,
        json={"parent_id": a, "request_id": str(uuid4()), "name": "分类"},
    ).json()["id"]
    root = create(client, h, **location(nested))
    parent = create(client, h, **location(nested, root["id"]))
    child = create(
        client,
        h,
        **location(nested, parent["id"]),
        body={
            "type": "doc",
            "content": [
                {"type": "paragraph", "content": [{"type": "text", "text": "内容不变"}]}
            ],
        },
    )

    def read(note):
        return client.get(f"{BASE}/{note['id']}", headers=h).json()

    def listing(**params):
        return {
            item["id"]
            for item in client.get(BASE, headers=h, params=params).json()["items"]
        }

    assert listing(folder_id=nested) == {root["id"]}
    for dest in [root, parent, child]:
        assert move(client, h, root, location(nested, dest["id"])).status_code == 422
    assert move(client, h, root, location(b, parent=root["id"])).status_code == 409
    assert move(client, h, root, location(b, parent["id"])).status_code == 409
    assert read(root) == root
    assert move(client, h, parent, location(b)).status_code == 200
    assert listing(folder_id=b) == {parent["id"]}
    assert read(child) == {
        **child,
        **location(b, parent["id"]),
        "location_version": 2,
    }
    assert move(client, h, child, location()).status_code == 409
    assert move(client, h, parent, location()).status_code == 409
    payload = {
        "expected_version": child["version"],
        "title": "继续写作",
        "body": child["body"],
    }
    edited = client.patch(f"{BASE}/{child['id']}", headers=h, json=payload).json()
    assert edited["version"] == 2 and edited["folder_id"] == b
    assert move(client, h, read(parent), location()).status_code == 200
    assert {parent["id"], child["id"]} <= listing(unassigned=True)
    assert read(child) == {**edited, "folder_id": None, "location_version": 3}
    assert (
        move(client, h, read(parent), location(nested, root["id"])).status_code == 200
    )
    assert read(child)["folder_id"] == nested
    assert child["id"] not in listing(unassigned=True)
    assert (
        client.get(
            BASE, headers=h, params={"unassigned": True, "folder_id": b}
        ).status_code
        == 422
    )


def test_placement_is_private_and_idempotent(
    client, superuser_token_headers, normal_user_token_headers
):
    h, other = superuser_token_headers, normal_user_token_headers
    a = make_folder(client, h)
    folder = create(client, h, folder_id=a)
    foreign = create(client, other)
    payload = {"request_id": str(uuid4()), "title": "重复提交"}
    note = create(client, h, **payload)
    assert move(client, other, note, location()).status_code == 404
    assert (
        move(client, h, note, location(make_folder(client, other))).status_code == 404
    )
    assert move(client, h, note, location(parent=foreign["id"])).status_code == 404
    assert (
        client.post(
            BASE,
            headers=h,
            json={
                **payload,
                "request_id": str(uuid4()),
                "parent_note_id": foreign["id"],
            },
        ).status_code
        == 404
    )
    target = location(a, folder["id"])
    assert move(client, h, note, target).status_code == 200
    assert create(client, h, **payload) == {**note, **target, "location_version": 2}
    assert client.post(BASE, headers=h, json={**payload, **target}).status_code == 409
    outline = client.get(BASE + "/outline", headers=h).json()["notes"]
    assert foreign["id"] not in [n["id"] for n in outline]
    assert next(n for n in outline if n["id"] == note["id"]) == {
        **target,
        "location_version": 2,
        "title": note["title"],
        "version": note["version"],
        "id": note["id"],
    }


def test_nested_notes_in_all_records_and_time_sort(client, superuser_token_headers):
    h = superuser_token_headers
    sid = make_folder(client, h)
    prefix = str(uuid4())
    root = create(client, h, title=prefix + " A", folder_id=sid)
    child = create(client, h, title=prefix + " B", **location(sid, root["id"]))
    loose = create(client, h, title=prefix + " C")

    def page(**filters):
        result = client.get(BASE, headers=h, params={"title": prefix, **filters})
        assert result.status_code == 200
        return [n["id"] for n in result.json()["items"]]

    assert page() == [loose["id"], child["id"], root["id"]]
    assert page(oldest_first=True, limit=2) == [root["id"], child["id"]]
    assert page(oldest_first=True, offset=2) == [loose["id"]]
    assert page(unassigned=True) == [loose["id"]]
    assert move(client, h, root, location()).status_code == 200
    assert page(unassigned=True) == [loose["id"], child["id"], root["id"]]
