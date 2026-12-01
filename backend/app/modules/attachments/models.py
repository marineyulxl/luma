from datetime import datetime
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Text,
    UniqueConstraint,
    Uuid,
    func,
)
from sqlmodel import Field, SQLModel, col


class Attachment(SQLModel, table=True):
    __tablename__ = "attachments"
    __table_args__ = (
        UniqueConstraint("owner_id", "id"),
        UniqueConstraint("storage_key"),
        CheckConstraint("byte_size >= 0", name="size"),
        CheckConstraint("status IN ('pending','ready','failed')", name="status"),
        CheckConstraint("status <> 'ready' OR sha256 IS NOT NULL", name="ready_hash"),
        {"comment": "附件元数据表"},
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid, primary_key=True, default=uuid4, nullable=False, comment="附件ID"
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
    storage_key: str = Field(
        sa_column=Column(Text, nullable=False, comment="文件存储键")
    )
    original_name: str = Field(
        sa_column=Column(Text, nullable=False, comment="原始文件名")
    )
    mime_type: str = Field(
        sa_column=Column(Text, nullable=False, comment="文件媒体类型")
    )
    byte_size: int = Field(
        sa_column=Column(BigInteger, nullable=False, comment="文件字节数")
    )
    sha256: str | None = Field(
        default=None, sa_column=Column(Text, nullable=True, comment="文件校验摘要")
    )
    status: str = Field(
        sa_column=Column(
            Text, nullable=False, server_default="pending", comment="文件状态"
        )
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


class ContentAttachment(SQLModel, table=True):
    __tablename__ = "content_attachments"
    __table_args__ = (
        ForeignKeyConstraint(
            ["owner_id", "content_id"],
            ["contents.owner_id", "contents.id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["owner_id", "attachment_id"],
            ["attachments.owner_id", "attachments.id"],
            ondelete="CASCADE",
        ),
        {"comment": "记录与附件关联表"},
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
    attachment_id: UUID = Field(
        sa_column=Column(Uuid, primary_key=True, nullable=False, comment="附件ID")
    )
    role: str = Field(
        sa_column=Column(Text, primary_key=True, nullable=False, comment="附件用途")
    )


Index("ix_content_attachments_owner_id", col(ContentAttachment.owner_id))
Index(
    "ix_content_attachments_owner_id_attachment_id",
    col(ContentAttachment.owner_id),
    col(ContentAttachment.attachment_id),
)
Index(
    "ix_content_attachments_owner_id_content_id",
    col(ContentAttachment.owner_id),
    col(ContentAttachment.content_id),
)
