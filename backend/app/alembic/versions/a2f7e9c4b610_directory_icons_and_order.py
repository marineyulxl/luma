"""空间与分类图标、创建幂等及排序索引。"""

import sqlalchemy as sa
from alembic import op

revision = "a2f7e9c4b610"
down_revision = "d8f3b1a50624"
branch_labels = None
depends_on = None

ICON_CHECK = (
    "(icon_kind IS NULL AND icon_value IS NULL AND icon_attachment_id IS NULL) OR "
    "(icon_kind IS NOT NULL AND ("
    "(icon_kind IN ('emoji', 'builtin') AND icon_value IS NOT NULL "
    "AND length(btrim(icon_value)) > 0 AND icon_attachment_id IS NULL) OR "
    "(icon_kind = 'image' AND icon_value IS NULL AND icon_attachment_id IS NOT NULL)))"
)


def upgrade() -> None:
    for table in ("spaces", "categories"):
        op.add_column(table, sa.Column("icon_kind", sa.Text(), comment="图标类型"))
        op.add_column(table, sa.Column("icon_value", sa.Text(), comment="图标值"))
        op.add_column(
            table, sa.Column("icon_attachment_id", sa.Uuid(), comment="图标附件ID")
        )
        op.add_column(
            table, sa.Column("create_request_id", sa.Uuid(), comment="新建请求ID")
        )
        op.add_column(
            table, sa.Column("create_request_hash", sa.Text(), comment="新建请求摘要")
        )
        op.create_unique_constraint(
            f"uq_{table}_create_request", table, ["owner_id", "create_request_id"]
        )
        op.create_check_constraint(f"ck_{table}_icon", table, ICON_CHECK)
        op.create_check_constraint(
            f"ck_{table}_create_request",
            table,
            "(create_request_id IS NULL) = (create_request_hash IS NULL)",
        )
        op.create_foreign_key(
            f"fk_{table}_icon_attachment",
            table,
            "attachments",
            ["owner_id", "icon_attachment_id"],
            ["owner_id", "id"],
            ondelete="RESTRICT",
        )
        op.create_index(
            f"ix_{table}_icon_attachment", table, ["owner_id", "icon_attachment_id"]
        )
    op.create_index("ix_spaces_order", "spaces", ["owner_id", "sort_order", "id"])
    op.create_index(
        "ix_categories_order",
        "categories",
        ["owner_id", "space_id", "parent_id", "sort_order", "id"],
    )


def downgrade() -> None:
    for table in ("categories", "spaces"):
        op.drop_index(f"ix_{table}_order", table_name=table)
        op.drop_index(f"ix_{table}_icon_attachment", table_name=table)
        op.drop_constraint(f"fk_{table}_icon_attachment", table, type_="foreignkey")
        op.drop_constraint(f"ck_{table}_create_request", table, type_="check")
        op.drop_constraint(f"ck_{table}_icon", table, type_="check")
        op.drop_constraint(f"uq_{table}_create_request", table, type_="unique")
        op.drop_column(table, "create_request_hash")
        op.drop_column(table, "create_request_id")
        op.drop_column(table, "icon_attachment_id")
        op.drop_column(table, "icon_value")
        op.drop_column(table, "icon_kind")
