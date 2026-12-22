"""笔记的上级和独立位置版本。"""

import sqlalchemy as sa
from alembic import op

revision = "f6c9a82db134"
down_revision = "e4b8c1d2a709"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "contents", sa.Column("parent_note_id", sa.Uuid(), comment="父笔记ID")
    )
    op.add_column(
        "contents",
        sa.Column(
            "location_version",
            sa.BigInteger(),
            nullable=False,
            server_default="1",
            comment="位置版本号",
        ),
    )
    op.create_foreign_key(
        "fk_contents_parent_note",
        "contents",
        "contents",
        ["owner_id", "parent_note_id"],
        ["owner_id", "id"],
        ondelete="RESTRICT",
    )
    op.create_check_constraint(
        "ck_contents_parent_note",
        "contents",
        "parent_note_id IS NULL OR parent_note_id <> id",
    )
    op.create_check_constraint(
        "ck_contents_location_version", "contents", "location_version > 0"
    )
    op.create_index(
        "ix_contents_parent_note", "contents", ["owner_id", "parent_note_id"]
    )


def downgrade() -> None:
    op.drop_index("ix_contents_parent_note", table_name="contents")
    op.drop_constraint("ck_contents_location_version", "contents", type_="check")
    op.drop_constraint("ck_contents_parent_note", "contents", type_="check")
    op.drop_constraint("fk_contents_parent_note", "contents", type_="foreignkey")
    op.drop_column("contents", "location_version")
    op.drop_column("contents", "parent_note_id")
