"""Persist private Studio threads separately from imported conversations."""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects.postgresql import JSONB

revision = "c3d710ba2f86"
down_revision = "b71ef213ae04"


def upgrade() -> None:
    op.create_table(
        "ai_threads",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column(
            "owner_id",
            sa.Uuid(),
            sa.ForeignKey("user.id", ondelete="CASCADE"),
            nullable=False,
        ),
        sa.Column("title", sa.String(100), nullable=False),
        sa.Column("head_id", sa.String(128), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
    )
    op.create_index(
        "ix_ai_threads_owner_updated", "ai_threads", ["owner_id", "updated_at"]
    )
    op.create_table(
        "ai_messages",
        sa.Column(
            "thread_id",
            sa.Uuid(),
            sa.ForeignKey("ai_threads.id", ondelete="CASCADE"),
            primary_key=True,
        ),
        sa.Column("id", sa.String(128), primary_key=True),
        sa.Column("parent_id", sa.String(128)),
        sa.Column("body", JSONB(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
    )


def downgrade() -> None:
    op.drop_table("ai_messages")
    op.drop_table("ai_threads")
