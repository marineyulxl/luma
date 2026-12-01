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


class Space(SQLModel, table=True):
    __tablename__ = "spaces"
    __table_args__ = (
        UniqueConstraint("owner_id", "id"),
        UniqueConstraint("owner_id", "name_key"),
        {"comment": "知识空间表"},
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid, primary_key=True, default=uuid4, nullable=False, comment="空间ID"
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
    description: str = Field(
        sa_column=Column(Text, nullable=False, server_default="", comment="简介")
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


class Category(SQLModel, table=True):
    __tablename__ = "categories"
    __table_args__ = (
        UniqueConstraint("owner_id", "id"),
        UniqueConstraint("owner_id", "space_id", "id"),
        ForeignKeyConstraint(
            ["owner_id", "space_id"],
            ["spaces.owner_id", "spaces.id"],
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["owner_id", "space_id", "parent_id"],
            ["categories.owner_id", "categories.space_id", "categories.id"],
            ondelete="RESTRICT",
        ),
        CheckConstraint("parent_id IS NULL OR parent_id <> id", name="not_self"),
        {"comment": "目录分类表"},
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid, primary_key=True, default=uuid4, nullable=False, comment="分类ID"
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
    space_id: UUID = Field(sa_column=Column(Uuid, nullable=False, comment="空间ID"))
    parent_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True, comment="上级分类ID")
    )
    name: str = Field(sa_column=Column(Text, nullable=False, comment="名称"))
    name_key: str = Field(sa_column=Column(Text, nullable=False, comment="规范化名称"))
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
    __tablename__ = "tags"
    __table_args__ = (
        UniqueConstraint("owner_id", "id"),
        UniqueConstraint("owner_id", "name_key"),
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
    "uq_categories_root",
    col(Category.owner_id),
    col(Category.space_id),
    col(Category.name_key),
    unique=True,
    postgresql_where=col(Category.parent_id).is_(None),
)
Index(
    "uq_categories_child",
    col(Category.owner_id),
    col(Category.space_id),
    col(Category.parent_id),
    col(Category.name_key),
    unique=True,
    postgresql_where=col(Category.parent_id).is_not(None),
)
Index(
    "ix_content_tags_owner_id_content_id",
    col(ContentTag.owner_id),
    col(ContentTag.content_id),
)
Index(
    "ix_content_tags_owner_id_tag_id", col(ContentTag.owner_id), col(ContentTag.tag_id)
)
