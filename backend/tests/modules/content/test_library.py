from importlib import import_module
from uuid import uuid4

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text

base = "/api/v1/contents"


def test_library_migration(database_engine):
    migration = import_module("app.alembic.versions.a91f8e32d512_note_library")
    with (
        database_engine.connect() as conn,
        Operations.context(MigrationContext.configure(conn)),
    ):
        assert conn.scalar(text("SELECT current_schema()")).startswith("luma_test_")
        migration.downgrade()
        owner = uuid4()
        conn.execute(
            text(
                """INSERT INTO "user" (id,username,hashed_password,is_active,is_superuser) VALUES (:id,:name,'test',true,false)"""
            ),
            {"id": owner, "name": owner.hex},
        )
        conn.execute(
            text(
                """INSERT INTO contents(id,owner_id,create_request_id,create_request_hash,title) VALUES (:id,:id,:id,'test','迁移')"""
            ),
            {"id": owner},
        )
        conn.execute(
            text(
                """INSERT INTO content_bodies(owner_id,content_id,body_json,plain_text) VALUES (:id,:id,cast(:doc as jsonb),'')"""
            ),
            {
                "id": owner,
                "doc": '{"type":"doc","content":[{"type":"paragraph","content":[{"type":"text","text":"搜"},{"type":"text","text":"索"}]}]}',
            },
        )
        migration.upgrade()
        assert (
            conn.scalar(
                text("select plain_text from content_bodies where content_id=:id"),
                {"id": owner},
            )
            == "搜索"
        )
        assert (
            conn.scalar(
                text("select title from note_revisions where content_id=:id"),
                {"id": owner},
            )
            == "迁移"
        )
        migration.downgrade()


def test_search_tags(client, superuser_token_headers, normal_user_token_headers):
    h = superuser_token_headers
    other = normal_user_token_headers
    url = "/api/v1/tags"
    name = uuid4().hex
    payload = {"name": name, "request_id": str(uuid4()), "color": "#123abc"}
    tag = client.post(url, json=payload, headers=h).json()
    assert tag["color"] == "#123abc"
    assert client.post(url, json=payload, headers=h).json() == tag
    assert (
        client.post(
            url,
            json={**payload, "name": name.upper(), "request_id": str(uuid4())},
            headers=h,
        ).status_code
        == 409
    )
    note = client.post(
        base,
        json={
            "title": "标题",
            "request_id": str(uuid4()),
            "tag_ids": [tag["id"]],
            "body": {
                "content": [
                    {
                        "type": "paragraph",
                        "content": [
                            {"type": "text", "text": "甲" * 280 + "全"},
                            {
                                "type": "text",
                                "text": "文AI%_",
                                "marks": [{"type": "bold"}],
                            },
                        ],
                    }
                ]
            },
        },
        headers=h,
    ).json()
    query = {"q": "全文ai%_", "tag_id": tag["id"], "include_preview": "true"}
    items = client.get(base, params=query, headers=h).json()["items"]
    assert len(items) == 1 and "全文AI%_" in items[0]["preview"]
    assert not client.get(base, params=query, headers=other).json()["items"]
    endpoint = f"{base}/{note['id']}/tags/{tag['id']}"
    assert (
        client.put(endpoint, params={"assigned": True}, headers=other).status_code
        == 404
    )
    assert client.put(endpoint, params={"assigned": False}, headers=h).json() == []
    assert not client.get(base, params=query, headers=h).json()["items"]
    assert client.put(endpoint, params={"assigned": True}, headers=h).json() == [
        tag["id"]
    ]
    edit = f"{url}/{tag['id']}"
    changed = client.patch(
        edit,
        json={"color": "#abcdef", "expected_updated_at": tag["updated_at"]},
        headers=h,
    ).json()
    assert changed["color"] == "#abcdef" and changed["name"] == name
    assert (
        client.delete(
            edit, params={"expected_updated_at": tag["updated_at"]}, headers=h
        ).status_code
        == 409
    )
    assert (
        client.delete(
            edit, params={"expected_updated_at": changed["updated_at"]}, headers=h
        ).status_code
        == 204
    )
    assert client.get(f"{base}/{note['id']}", headers=h).json()["tag_ids"] == []
