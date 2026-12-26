"""标签颜色、笔记历史及可搜索的连续行内文本。"""

from typing import Any

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "a91f8e32d512"
down_revision = "f6c9a82db134"
branch_labels = None
depends_on = None


def _text(node: dict[str, Any]) -> str:
    if node.get("type") == "hardBreak":
        return "\n"
    sep = (
        ""
        if node.get("type") in {"paragraph", "heading", "detailsSummary", "codeBlock"}
        else "\n"
    )
    return str(node.get("text") or "") + sep.join(
        _text(child) for child in node.get("content", [])
    )


def upgrade() -> None:
    op.add_column(
        "tags",
        sa.Column(
            "color",
            sa.Text(),
            nullable=False,
            server_default="#2563eb",
            comment="标签颜色",
        ),
    )
    op.add_column(
        "tags", sa.Column("create_request_id", sa.Uuid(), comment="首次创建请求")
    )
    op.create_unique_constraint(
        "uq_tag_request", "tags", ["owner_id", "create_request_id"]
    )
    op.add_column(
        "content_bodies",
        sa.Column(
            "history_due", sa.DateTime(timezone=True), comment="下次历史快照时间"
        ),
    )
    op.add_column(
        "content_bodies",
        sa.Column(
            "history_start", sa.DateTime(timezone=True), comment="当前编辑周期起点"
        ),
    )
    op.create_index("ix_content_bodies_history_due", "content_bodies", ["history_due"])
    op.create_table(
        "note_revisions",
        sa.Column(
            "owner_id",
            sa.Uuid(),
            sa.ForeignKey("user.id", ondelete="RESTRICT"),
            nullable=False,
            comment="所有者ID",
        ),
        sa.Column("content_id", sa.Uuid(), primary_key=True, comment="记录ID"),
        sa.Column("version", sa.BigInteger(), primary_key=True, comment="保存版本"),
        sa.Column("title", sa.Text(), nullable=False, comment="当时标题"),
        sa.Column("body_json", JSONB, nullable=False, comment="结构化正文"),
        sa.Column(
            "created_at", sa.DateTime(timezone=True), nullable=False, comment="快照时间"
        ),
        sa.ForeignKeyConstraint(
            ["owner_id", "content_id"],
            ["contents.owner_id", "contents.id"],
            ondelete="CASCADE",
        ),
        comment="笔记历史版本",
    )
    op.execute("""INSERT INTO note_revisions(owner_id,content_id,version,title,body_json,created_at)
      SELECT c.owner_id,c.id,c.version,c.title,b.body_json,b.updated_at FROM contents c
      JOIN content_bodies b ON c.id=b.content_id AND c.owner_id=b.owner_id""")
    op.execute("""INSERT INTO content_attachments(owner_id,content_id,attachment_id,role)
      SELECT owner_id,content_id,attachment_id,'history_image' FROM content_attachments
      WHERE role='body_image' ON CONFLICT DO NOTHING""")
    conn = op.get_bind()
    rows = conn.execute(
        sa.text(
            "SELECT content_id, body_json, plain_text FROM content_bodies"
        ).execution_options(yield_per=100)
    )
    for row in rows:
        text = _text(row.body_json)
        if text != row.plain_text:
            conn.execute(
                sa.text(
                    "UPDATE content_bodies SET plain_text=:body WHERE content_id=:id"
                ),
                {"body": text, "id": row.content_id},
            )


def downgrade() -> None:
    op.execute("DELETE FROM content_attachments WHERE role='history_image'")
    op.drop_table("note_revisions")
    op.drop_index("ix_content_bodies_history_due", table_name="content_bodies")
    op.drop_column("content_bodies", "history_due")
    op.drop_column("content_bodies", "history_start")
    op.drop_constraint("uq_tag_request", "tags", type_="unique")
    op.drop_column("tags", "create_request_id")
    op.drop_column("tags", "color")
