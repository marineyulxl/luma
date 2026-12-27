from importlib import import_module
from uuid import uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import Connection, inspect, text
from sqlalchemy.exc import IntegrityError

from tests.database import temporary_schema_engine


def test_directory_migration_preserves_rows_and_enforces_constraints():
    migration = import_module(
        "app.alembic.versions.a2f7e9c4b610_directory_icons_and_order"
    )
    folders = import_module("app.alembic.versions.b71ef213ae04_unify_folders")
    owner, other_owner, space, category, attachment, request = (
        uuid4() for _ in range(6)
    )
    with temporary_schema_engine() as engine, engine.connect() as conn:
        assert conn.scalar(text("SELECT current_schema()")).startswith("luma_test_")
        context = MigrationContext.configure(conn)
        with Operations.context(context):
            folders.downgrade()
            migration.downgrade()
            for user in (owner, other_owner):
                conn.execute(
                    text(
                        'INSERT INTO "user" (id, username, hashed_password, is_active, is_superuser) '
                        "VALUES (:id, :name, :password, true, false)"
                    ),
                    {"id": user, "name": user.hex, "password": "unused-test-hash"},
                )
            conn.execute(
                text(
                    "INSERT INTO spaces (id, owner_id, name, name_key) VALUES (:id, :owner, 'Tech', 'tech')"
                ),
                {"id": space, "owner": owner},
            )
            conn.execute(
                text(
                    "INSERT INTO categories (id, owner_id, space_id, name, name_key) "
                    "VALUES (:id, :owner, :space, 'React', 'react')"
                ),
                {"id": category, "owner": owner, "space": space},
            )
            migration.upgrade()

        inspector = inspect(conn)
        for table in ("spaces", "categories"):
            names = {index["name"] for index in inspector.get_indexes(table)}
            assert {f"ix_{table}_order", f"ix_{table}_icon_attachment"} <= names
        assert conn.execute(
            text(
                "SELECT name, icon_kind, create_request_id FROM spaces WHERE id = :id"
            ),
            {"id": space},
        ).one() == ("Tech", None, None)
        assert conn.execute(
            text(
                "SELECT name, icon_kind, create_request_id FROM categories WHERE id = :id"
            ),
            {"id": category},
        ).one() == ("React", None, None)

        conn.execute(
            text(
                "INSERT INTO attachments (id, owner_id, storage_key, original_name, mime_type, byte_size) "
                "VALUES (:id, :owner, :key, 'icon.png', 'image/png', 0)"
            ),
            {"id": attachment, "owner": other_owner, "key": attachment.hex},
        )
        for table, node in (("spaces", space), ("categories", category)):
            reject_update(conn, table, node, "icon_kind = 'image'")
            reject_update(conn, table, node, "icon_value = 'folder'")
            reject_update(conn, table, node, "icon_kind = 'emoji'")
            reject_update(
                conn, table, node, "create_request_id = :request", request=request
            )
            reject_update(
                conn,
                table,
                node,
                "icon_kind = 'image', icon_attachment_id = :attachment",
                attachment=attachment,
            )
            conn.execute(
                text(
                    f"UPDATE {table} SET icon_kind = 'builtin', icon_value = 'folder', "
                    "create_request_id = :request, create_request_hash = 'hash' WHERE id = :id"
                ),
                {"id": node, "request": request if node == space else uuid4()},
            )
        with pytest.raises(IntegrityError), conn.begin_nested():
            conn.execute(
                text(
                    "INSERT INTO spaces (id, owner_id, name, name_key, create_request_id, create_request_hash) "
                    "VALUES (:id, :owner, 'Other', 'other', :request, 'hash')"
                ),
                {"id": uuid4(), "owner": owner, "request": request},
            )
        conn.execute(
            text("UPDATE attachments SET owner_id = :owner WHERE id = :id"),
            {"owner": owner, "id": attachment},
        )
        conn.execute(
            text(
                "UPDATE categories SET icon_kind = 'image', icon_value = NULL, "
                "icon_attachment_id = :attachment WHERE id = :id"
            ),
            {"attachment": attachment, "id": category},
        )
        with pytest.raises(IntegrityError), conn.begin_nested():
            conn.execute(
                text("DELETE FROM attachments WHERE id = :id"), {"id": attachment}
            )

        with Operations.context(context):
            for sid, cid, deleted in [
                (None, None, False),
                (space, None, False),
                (space, category, True),
            ]:
                conn.execute(
                    text("""INSERT INTO contents
                (id,owner_id,create_request_id,create_request_hash,space_id,category_id,deleted_at)
                VALUES (:id,:owner,:id,'hash',:space,:category,CASE WHEN :deleted THEN now() END)"""),
                    {
                        "id": uuid4(),
                        "owner": owner,
                        "space": sid,
                        "category": cid,
                        "deleted": deleted,
                    },
                )
            folders.upgrade()
            assert set(
                conn.execute(
                    text("SELECT folder_id, deleted_at IS NOT NULL FROM contents")
                ).all()
            ) == {(None, False), (space, False), (category, True)}

            assert (
                conn.scalar(
                    text("SELECT parent_id FROM folders WHERE id=:id"), {"id": category}
                )
                == space
            )
            assert (
                conn.scalar(
                    text("SELECT icon_attachment_id FROM folders WHERE id=:id"),
                    {"id": category},
                )
                == attachment
            )
            folders.downgrade()
            assert set(
                conn.execute(text("SELECT space_id, category_id FROM contents")).all()
            ) == {(None, None), (space, None), (space, category)}
            assert (
                conn.scalar(
                    text("SELECT space_id FROM categories WHERE id=:id"),
                    {"id": category},
                )
                == space
            )
            folders.upgrade()


def reject_update(
    conn: Connection, table: str, node: object, assignment: str, **params: object
) -> None:
    with pytest.raises(IntegrityError), conn.begin_nested():
        conn.execute(
            text(f"UPDATE {table} SET {assignment} WHERE id = :id"),
            {"id": node, **params},
        )
