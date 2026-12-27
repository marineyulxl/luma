from datetime import timedelta
from importlib import import_module
from uuid import uuid4

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import text
from sqlmodel import Session

from app.core.time import get_datetime_utc
from app.modules.content import history, service
from tests.database import temporary_schema_engine

base = "/api/v1/contents"


def test_library_migration():
    migration = import_module("app.alembic.versions.a91f8e32d512_note_library")
    with (
        temporary_schema_engine() as engine,
        engine.connect() as conn,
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


def test_revision_lifecycle(
    client,
    superuser_token_headers,
    normal_user_token_headers,
    database_engine,
    monkeypatch,
):
    h = superuser_token_headers
    now = get_datetime_utc()
    monkeypatch.setattr(service, "get_datetime_utc", lambda: now)
    note = client.post(
        base, json={"title": "初稿", "request_id": str(uuid4())}, headers=h
    ).json()
    path = f"{base}/{note['id']}"
    url = path + "/history"

    def versions():
        return [r["version"] for r in client.get(url, headers=h).json()]

    def tick():
        with Session(database_engine) as session:
            history.collect_due(session, now)

    assert versions() == [1]
    for v in range(1, 11):
        now += timedelta(minutes=1)
        r = client.patch(
            path,
            json={"title": str(v), "body": note["body"], "expected_version": v},
            headers=h,
        )
        assert r.status_code == 200
        tick()
    assert versions() == [11, 1]
    now += timedelta(minutes=2)
    tick()
    assert versions()[0] == 11
    assert client.get(url + "/1", headers=normal_user_token_headers).status_code == 404
    assert (
        client.post(
            url + "/1/restore", headers=h, json={"expected_version": 1}
        ).status_code
        == 409
    )
    r = client.patch(
        path,
        json={"title": "当前", "body": note["body"], "expected_version": 11},
        headers=h,
    )
    assert r.status_code == 200
    result = client.post(
        url + "/1/restore", headers=h, json={"expected_version": 12}
    ).json()
    assert result["title"] == "初稿" and result["version"] == 13
    assert versions()[:2] == [13, 12]
    assert client.get(url + "/12", headers=h).json()["title"] == "当前"
    now += timedelta(minutes=3)
    tick()
    assert versions()[:2] == [13, 12]


def test_markdown_directory_and_retry(client, superuser_token_headers):
    h = superuser_token_headers
    url = "/api/v1/imports/markdown"
    root = uuid4().hex
    data = {
        "batch_id": str(uuid4()),
        "path": root + "/技术/原理/笔记.md",
        "source": "# 中文",
        "title": "中文",
        "body": {"content": []},
    }
    r = client.post(url, headers=h, json=data)
    assert r.status_code == 200, r.text
    note = client.get(f"{base}/{r.json()['content_id']}", headers=h).json()
    assert note["folder_id"]
    assert client.post(url, headers=h, json=data).json() == {
        **r.json(),
        "skipped": True,
    }
    assert (
        client.post(url, headers=h, json={**data, "path": "../bad.md"}).status_code
        == 422
    )
    assert (
        client.post(
            url, headers=h, json={**data, "path": root + "/技术/原理/第二篇.md"}
        ).status_code
        == 200
    )


def test_idle_snapshot_after_close_and_dedup(
    client, superuser_token_headers, database_engine, monkeypatch
):
    h = superuser_token_headers
    now = get_datetime_utc()
    monkeypatch.setattr(service, "get_datetime_utc", lambda: now)
    note = client.post(
        base, json={"request_id": str(uuid4()), "title": "new"}, headers=h
    ).json()
    path = f"{base}/{note['id']}"

    def tick(seconds):
        with Session(database_engine) as session:
            history.collect_due(session, now + timedelta(seconds=seconds))
        return [r["version"] for r in client.get(path + "/history", headers=h).json()]

    for version in (1, 2):
        response = client.patch(
            path,
            headers=h,
            json={"expected_version": version, "title": "idle", "body": note["body"]},
        )
        assert response.status_code == 200
        assert tick(119) == ([1] if version == 1 else [2, 1])
        assert tick(120) == [2, 1]
        assert tick(130) == [2, 1]
        now += timedelta(seconds=140)
    assert (
        client.delete(path, params={"expected_version": 3}, headers=h).status_code
        == 204
    )
    assert client.get(path + "/history", headers=h).status_code == 404
    assert client.get(path + "/history/1", headers=h).status_code == 404
