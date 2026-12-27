from importlib import import_module
from uuid import uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import inspect, text
from sqlalchemy.exc import IntegrityError

from tests.database import temporary_schema_engine


def test_note_placement_migration():
    migration = import_module("app.alembic.versions.f6c9a82db134_note_placement")
    with (
        temporary_schema_engine() as engine,
        engine.connect() as conn,
        Operations.context(MigrationContext.configure(conn)),
    ):
        assert conn.scalar(text("SELECT current_schema()")).startswith("luma_test_")
        if "parent_note_id" in {
            col["name"] for col in inspect(conn).get_columns("contents")
        }:
            migration.downgrade()
        ids = [uuid4(), uuid4()]
        for note in ids:
            conn.execute(
                text(
                    "INSERT INTO \"user\" (id, username, hashed_password, is_active, is_superuser) VALUES (:id,:name,'unused',true,false)"
                ),
                {"id": note, "name": note.hex},
            )
            conn.execute(
                text(
                    "INSERT INTO contents (id,owner_id,create_request_id,create_request_hash,title) VALUES (:id,:id,:id,'hash','保留标题')"
                ),
                {"id": note},
            )
            conn.execute(
                text("""INSERT INTO content_bodies(owner_id,content_id,body_json,plain_text)
                VALUES (:id,:id,jsonb_build_object('type','doc'),'保留正文')"""),
                {"id": note},
            )
        original = text(
            "SELECT c.id,title,c.updated_at,version,b.body_json,b.plain_text FROM contents c JOIN content_bodies b ON c.id=b.content_id WHERE c.id=:id"
        )
        row = conn.execute(original, {"id": ids[0]}).one()
        migration.upgrade()
        assert conn.execute(original, {"id": ids[0]}).one() == row
        assert conn.execute(
            text("SELECT parent_note_id, location_version FROM contents WHERE id=:id"),
            {"id": ids[0]},
        ).one() == (None, 1)
        for invalid in ids:
            with pytest.raises(IntegrityError), conn.begin_nested():
                conn.execute(
                    text("UPDATE contents SET parent_note_id=:parent WHERE id=:id"),
                    {"id": ids[0], "parent": invalid},
                )
        migration.downgrade()
        assert conn.execute(original, {"id": ids[0]}).one() == row
