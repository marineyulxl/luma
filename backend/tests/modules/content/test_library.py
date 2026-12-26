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
