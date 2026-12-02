"""支持自定义账号，无需邮箱注册。"""

from alembic import op
import sqlalchemy as sa

revision = "d8f3b1a50624"
down_revision = "c7e2a9d4f603"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("user", sa.Column("username", sa.String(32), nullable=True))
    op.create_index("ix_user_username", "user", ["username"], unique=True)
    op.alter_column("user", "email", existing_type=sa.String(255), nullable=True)


def downgrade():
    # 无邮箱账号存在时拒绝回退，避免伪造邮箱或删除用户。
    op.alter_column("user", "email", existing_type=sa.String(255), nullable=False)
    op.drop_index("ix_user_username", table_name="user")
    op.drop_column("user", "username")
