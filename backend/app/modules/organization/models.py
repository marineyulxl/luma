from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlmodel import Field, SQLModel, col

ICON_CHECK = (
    "(icon_kind IS NULL AND icon_value IS NULL AND icon_attachment_id IS NULL) OR "
    "(icon_kind IS NOT NULL AND ("
    "(icon_kind IN ('emoji', 'builtin') AND icon_value IS NOT NULL "
    "AND length(btrim(icon_value)) > 0 AND icon_attachment_id IS NULL) OR "
    "(icon_kind = 'image' AND icon_value IS NULL AND icon_attachment_id IS NOT NULL)))"
)
CREATE_REQUEST_CHECK = "(create_request_id IS NULL) = (create_request_hash IS NULL)"


class Folder(SQLModel, table=True):
    __tablename__ = "folders"
    __table_args__ = (
        UniqueConstraint("owner_id", "id"),
        UniqueConstraint(
            "owner_id", "create_request_id", name="uq_folders_create_request"
        ),
        ForeignKeyConstraint(
            ["owner_id", "icon_attachment_id"],
            ["attachments.owner_id", "attachments.id"],
            ondelete="RESTRICT",
            name="fk_folders_icon_attachment",
        ),
        CheckConstraint(ICON_CHECK, name="ck_folders_icon"),
        CheckConstraint(CREATE_REQUEST_CHECK, name="ck_folders_create_request"),
        ForeignKeyConstraint(
            ["owner_id", "parent_id"],
            ["folders.owner_id", "folders.id"],
            ondelete="RESTRICT",
        ),
        CheckConstraint("parent_id IS NULL OR parent_id <> id", name="not_self"),
        {"comment": "文件夹表"},
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid, primary_key=True, default=uuid4, nullable=False, comment="文件夹ID"
        ),
    )
    owner_id: UUID = Field(
        sa_column=Column(
            Uuid,
            ForeignKey("user.id", ondelete="RESTRICT"),
            nullable=False,
            comment="所有者ID",
        )
    )
    description: str = Field(
        default="",
        sa_column=Column(Text, nullable=False, server_default="", comment="简介"),
    )
    parent_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True, comment="上级文件夹ID")
    )
    name: str = Field(sa_column=Column(Text, nullable=False, comment="名称"))
    name_key: str = Field(sa_column=Column(Text, nullable=False, comment="规范化名称"))
    icon_kind: str | None = Field(
        default=None, sa_column=Column(Text, comment="图标类型")
    )
    icon_value: str | None = Field(
        default=None, sa_column=Column(Text, comment="图标值")
    )
    icon_attachment_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, comment="图标附件ID")
    )
    create_request_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, comment="新建请求ID")
    )
    create_request_hash: str | None = Field(
        default=None, sa_column=Column(Text, comment="新建请求摘要")
    )
    sort_order: int = Field(
        sa_column=Column(Integer, nullable=False, server_default="0", comment="排序值")
    )
    created_at: datetime = Field(
        sa_column=Column(
            DateTime(timezone=True),
            nullable=False,
            server_default=func.now(),
            comment="创建时间",
        )
    )
    updated_at: datetime = Field(
        sa_column=Column(
            DateTime(timezone=True),
            nullable=False,
            server_default=func.now(),
            comment="更新时间",
        )
    )


class Tag(SQLModel, table=True):
    color: str = Field(
        default="#2563eb",
        sa_column=Column(
            Text, nullable=False, server_default="#2563eb", comment="标签颜色"
        ),
    )
    create_request_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True, comment="首次创建请求")
    )
    __tablename__ = "tags"
    __table_args__ = (
        UniqueConstraint("owner_id", "id"),
        UniqueConstraint("owner_id", "name_key"),
        UniqueConstraint("owner_id", "create_request_id", name="uq_tag_request"),
        {"comment": "标签表"},
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid, primary_key=True, default=uuid4, nullable=False, comment="标签ID"
        ),
    )
    owner_id: UUID = Field(
        sa_column=Column(
            Uuid,
            ForeignKey("user.id", ondelete="RESTRICT"),
            nullable=False,
            comment="所有者ID",
        )
    )
    name: str = Field(sa_column=Column(Text, nullable=False, comment="名称"))
    name_key: str = Field(sa_column=Column(Text, nullable=False, comment="规范化名称"))
    created_at: datetime = Field(
        sa_column=Column(
            DateTime(timezone=True),
            nullable=False,
            server_default=func.now(),
            comment="创建时间",
        )
    )
    updated_at: datetime = Field(
        sa_column=Column(
            DateTime(timezone=True),
            nullable=False,
            server_default=func.now(),
            comment="更新时间",
        )
    )


class ContentTag(SQLModel, table=True):
    __tablename__ = "content_tags"
    __table_args__ = (
        ForeignKeyConstraint(
            ["owner_id", "content_id"],
            ["contents.owner_id", "contents.id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["owner_id", "tag_id"], ["tags.owner_id", "tags.id"], ondelete="CASCADE"
        ),
        {"comment": "记录与标签关联表"},
    )
    owner_id: UUID = Field(
        sa_column=Column(
            Uuid,
            ForeignKey("user.id", ondelete="RESTRICT"),
            nullable=False,
            comment="所有者ID",
        )
    )
    content_id: UUID = Field(
        sa_column=Column(Uuid, primary_key=True, nullable=False, comment="记录ID")
    )
    tag_id: UUID = Field(
        sa_column=Column(Uuid, primary_key=True, nullable=False, comment="标签ID")
    )
    created_at: datetime = Field(
        sa_column=Column(
            DateTime(timezone=True),
            nullable=False,
            server_default=func.now(),
            comment="创建时间",
        )
    )


Index(
    "uq_folders_root",
    col(Folder.owner_id),
    col(Folder.name_key),
    unique=True,
    postgresql_where=col(Folder.parent_id).is_(None),
)
Index(
    "ix_folders_order",
    col(Folder.owner_id),
    col(Folder.parent_id),
    col(Folder.sort_order),
    col(Folder.id),
)
Index(
    "ix_folders_icon_attachment",
    col(Folder.owner_id),
    col(Folder.icon_attachment_id),
)
Index(
    "uq_folders_child",
    col(Folder.owner_id),
    col(Folder.parent_id),
    col(Folder.name_key),
    unique=True,
    postgresql_where=col(Folder.parent_id).is_not(None),
)
Index(
    "ix_content_tags_owner_id_content_id",
    col(ContentTag.owner_id),
    col(ContentTag.content_id),
)
Index(
    "ix_content_tags_owner_id_tag_id", col(ContentTag.owner_id), col(ContentTag.tag_id)
)
