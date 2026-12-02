"""添加登录会话表。"""
from alembic import op
import sqlalchemy as sa
revision = "c7e2a9d4f603"
down_revision = "b4c8d2e6f901"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table("auth_session",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("user.id", ondelete="CASCADE"), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked", sa.Boolean(), nullable=False))
    op.create_index("ix_auth_session_user_id", "auth_session", ["user_id"])


def downgrade():
    op.drop_table("auth_session")
