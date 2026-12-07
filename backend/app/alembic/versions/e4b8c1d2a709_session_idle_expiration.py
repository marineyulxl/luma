"""为认证会话增加最近刷新时间。"""

import sqlalchemy as sa
from alembic import op

revision = "e4b8c1d2a709"
down_revision = "a2f7e9c4b610"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "auth_session",
        sa.Column(
            "last_refreshed_at",
            sa.DateTime(timezone=True),
            nullable=False,
            server_default=sa.func.now(),
            comment="最近刷新时间",
        ),
    )


def downgrade() -> None:
    op.drop_column("auth_session", "last_refreshed_at")
