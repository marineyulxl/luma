from datetime import datetime
from typing import Any
from uuid import UUID, uuid4

from sqlalchemy import (
    BigInteger,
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
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel, col


class Content(SQLModel, table=True):
    __tablename__ = "contents"
    __table_args__ = (
        UniqueConstraint("owner_id", "id"),
        UniqueConstraint("owner_id", "create_request_id"),
        ForeignKeyConstraint(
            ["owner_id", "space_id"],
            ["spaces.owner_id", "spaces.id"],
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["owner_id", "space_id", "category_id"],
            ["categories.owner_id", "categories.space_id", "categories.id"],
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["owner_id", "parent_note_id"],
            ["contents.owner_id", "contents.id"],
            name="fk_contents_parent_note",
            ondelete="RESTRICT",
        ),
        CheckConstraint(
            "parent_note_id IS NULL OR parent_note_id <> id",
            name="ck_contents_parent_note",
        ),
        CheckConstraint("location_version > 0", name="ck_contents_location_version"),
        Index("ix_contents_parent_note", "owner_id", "parent_note_id"),
        CheckConstraint("version > 0", name="version_positive"),
        CheckConstraint("lifecycle_status IN ('active','archived')", name="lifecycle"),
        CheckConstraint(
            "category_id IS NULL OR space_id IS NOT NULL", name="category_space"
        ),
        CheckConstraint(
            "content_type IS NULL OR content_type IN ('knowledge','experience','memory_note','thought')",
            name="content_type",
        ),
        CheckConstraint(
            "learning_state IS NULL OR learning_state IN ('to_learn','learning','understood','applied')",
            name="learning",
        ),
        {"comment": "记录主表"},
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid, primary_key=True, default=uuid4, nullable=False, comment="记录ID"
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
    create_request_id: UUID = Field(
        sa_column=Column(Uuid, nullable=False, comment="新建请求ID")
    )
    create_request_hash: str = Field(
        sa_column=Column(Text, nullable=False, comment="新建请求摘要")
    )
    title: str = Field(
        sa_column=Column(Text, nullable=False, server_default="", comment="标题")
    )
    content_type: str | None = Field(
        default=None, sa_column=Column(Text, nullable=True, comment="内容类型")
    )
    space_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True, comment="空间ID")
    )
    category_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True, comment="分类ID")
    )
    parent_note_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True, comment="父笔记ID")
    )
    location_version: int = Field(
        sa_column=Column(
            BigInteger, nullable=False, server_default="1", comment="位置版本号"
        )
    )
    learning_state: str | None = Field(
        default=None, sa_column=Column(Text, nullable=True, comment="学习状态")
    )
    lifecycle_status: str = Field(
        sa_column=Column(
            Text, nullable=False, server_default="active", comment="生命周期状态"
        )
    )
    version: int = Field(
        sa_column=Column(
            BigInteger, nullable=False, server_default="1", comment="并发版本号"
        )
    )
    deleted_at: datetime | None = Field(
        default=None,
        sa_column=Column(DateTime(timezone=True), nullable=True, comment="删除时间"),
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


class ContentBody(SQLModel, table=True):
    history_due: datetime | None = Field(
        default=None,
        sa_column=Column(
            DateTime(timezone=True), index=True, comment="下次历史快照时间"
        ),
    )
    history_start: datetime | None = Field(
        default=None,
        sa_column=Column(DateTime(timezone=True), comment="当前编辑周期起点"),
    )
    __tablename__ = "content_bodies"
    __table_args__ = (
        UniqueConstraint("owner_id", "content_id"),
        ForeignKeyConstraint(
            ["owner_id", "content_id"],
            ["contents.owner_id", "contents.id"],
            ondelete="CASCADE",
        ),
        CheckConstraint(
            "jsonb_typeof(body_json) = 'object' AND COALESCE(body_json->>'type', '') = 'doc'",
            name="document",
        ),
        CheckConstraint("schema_version > 0", name="schema_version"),
        {"comment": "记录正文表"},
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
    body_json: dict[str, Any] | list[Any] = Field(
        sa_column=Column(JSONB, nullable=False, comment="结构化正文")
    )
    plain_text: str = Field(
        sa_column=Column(Text, nullable=False, comment="正文纯文本")
    )
    schema_version: int = Field(
        sa_column=Column(
            Integer, nullable=False, server_default="1", comment="正文结构版本"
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


class NoteRevision(SQLModel, table=True):
    __tablename__ = "note_revisions"
    __table_args__ = (
        ForeignKeyConstraint(
            ["owner_id", "content_id"],
            ["contents.owner_id", "contents.id"],
            ondelete="CASCADE",
        ),
        {"comment": "笔记历史版本"},
    )
    owner_id: UUID = Field(
        sa_column=Column(
            Uuid,
            ForeignKey("user.id", ondelete="RESTRICT"),
            nullable=False,
            comment="所有者ID",
        )
    )
    content_id: UUID = Field(sa_column=Column(Uuid, primary_key=True, comment="记录ID"))
    version: int = Field(
        sa_column=Column(BigInteger, primary_key=True, comment="保存版本")
    )
    title: str = Field(sa_column=Column(Text, nullable=False, comment="当时标题"))
    body_json: dict[str, Any] = Field(
        sa_column=Column(JSONB, nullable=False, comment="结构化正文")
    )
    created_at: datetime = Field(
        sa_column=Column(DateTime(timezone=True), nullable=False, comment="快照时间")
    )


class ContentRelation(SQLModel, table=True):
    __tablename__ = "content_relations"
    __table_args__ = (
        UniqueConstraint("owner_id", "id"),
        UniqueConstraint(
            "owner_id", "from_content_id", "to_content_id", "relation_type"
        ),
        ForeignKeyConstraint(
            ["owner_id", "from_content_id"],
            ["contents.owner_id", "contents.id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["owner_id", "to_content_id"],
            ["contents.owner_id", "contents.id"],
            ondelete="CASCADE",
        ),
        CheckConstraint("from_content_id <> to_content_id", name="not_self"),
        CheckConstraint(
            "relation_type IN ('related_to','prerequisite','application','contrast')",
            name="type",
        ),
        CheckConstraint(
            "relation_type <> 'related_to' OR from_content_id < to_content_id",
            name="canonical",
        ),
        {"comment": "记录关系表"},
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid, primary_key=True, default=uuid4, nullable=False, comment="关系ID"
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
    from_content_id: UUID = Field(
        sa_column=Column(Uuid, nullable=False, comment="关系起点记录")
    )
    to_content_id: UUID = Field(
        sa_column=Column(Uuid, nullable=False, comment="关系终点记录")
    )
    relation_type: str = Field(
        sa_column=Column(Text, nullable=False, comment="关系类型")
    )
    note: str = Field(
        sa_column=Column(Text, nullable=False, server_default="", comment="关系说明")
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


class ContentSource(SQLModel, table=True):
    __tablename__ = "content_sources"
    __table_args__ = (
        UniqueConstraint("owner_id", "id"),
        ForeignKeyConstraint(
            ["owner_id", "content_id"],
            ["contents.owner_id", "contents.id"],
            ondelete="CASCADE",
        ),
        ForeignKeyConstraint(
            ["owner_id", "source_version_id"],
            ["source_versions.owner_id", "source_versions.id"],
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["owner_id", "source_version_id", "normalized_document_id"],
            [
                "normalized_documents.owner_id",
                "normalized_documents.source_version_id",
                "normalized_documents.id",
            ],
            ondelete="RESTRICT",
        ),
        {"comment": "记录来源引用表"},
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid, primary_key=True, default=uuid4, nullable=False, comment="来源引用ID"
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
    content_id: UUID = Field(sa_column=Column(Uuid, nullable=False, comment="记录ID"))
    source_version_id: UUID = Field(
        sa_column=Column(Uuid, nullable=False, comment="来源版本ID")
    )
    normalized_document_id: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True, comment="解析结果ID")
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


class IndexJob(SQLModel, table=True):
    __tablename__ = "index_jobs"
    __table_args__ = (
        UniqueConstraint("owner_id", "id"),
        UniqueConstraint(
            "content_id", "content_version", "index_kind", "processor_version"
        ),
        ForeignKeyConstraint(
            ["owner_id", "content_id"],
            ["contents.owner_id", "contents.id"],
            ondelete="CASCADE",
        ),
        CheckConstraint(
            "status IN ('queued','processing','success','failed','cancelled')",
            name="status",
        ),
        CheckConstraint(
            "(status = 'processing') = (lease_token IS NOT NULL AND lease_until IS NOT NULL) AND ((lease_token IS NULL) = (lease_until IS NULL))",
            name="lease",
        ),
        CheckConstraint(
            "content_version > 0 AND attempt_count >= 0", name="version_attempt"
        ),
        CheckConstraint("index_kind = 'search'", name="kind"),
        {"comment": "索引任务表"},
    )
    content_id: UUID = Field(sa_column=Column(Uuid, nullable=False, comment="记录ID"))
    content_version: int = Field(
        sa_column=Column(BigInteger, nullable=False, comment="记录版本")
    )
    index_kind: str = Field(sa_column=Column(Text, nullable=False, comment="索引类型"))
    processor_version: str = Field(
        sa_column=Column(Text, nullable=False, comment="处理器版本")
    )
    status: str = Field(
        sa_column=Column(
            Text, nullable=False, server_default="queued", comment="任务状态"
        )
    )
    attempt_count: int = Field(
        sa_column=Column(
            Integer, nullable=False, server_default="0", comment="尝试次数"
        )
    )
    lease_token: UUID | None = Field(
        default=None, sa_column=Column(Uuid, nullable=True, comment="租约标识")
    )
    lease_until: datetime | None = Field(
        default=None,
        sa_column=Column(
            DateTime(timezone=True), nullable=True, comment="租约到期时间"
        ),
    )
    error_detail: str | None = Field(
        default=None, sa_column=Column(Text, nullable=True, comment="错误说明")
    )
    id: UUID = Field(
        default_factory=uuid4,
        sa_column=Column(
            Uuid,
            primary_key=True,
            default=uuid4,
            nullable=False,
            comment="索引任务表ID",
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
    created_at: datetime = Field(
        sa_column=Column(
            DateTime(timezone=True),
            nullable=False,
            server_default=func.now(),
            comment="创建时间",
        )
    )


Index(
    "ix_contents_recent",
    col(Content.owner_id),
    col(Content.updated_at).desc(),
    col(Content.id).desc(),
    postgresql_where=col(Content.deleted_at).is_(None),
)
Index(
    "ix_contents_trash",
    col(Content.owner_id),
    col(Content.deleted_at).desc(),
    col(Content.id).desc(),
    postgresql_where=col(Content.deleted_at).is_not(None),
)
Index(
    "ix_contents_location",
    col(Content.owner_id),
    col(Content.space_id),
    col(Content.category_id),
    col(Content.updated_at).desc(),
    col(Content.id).desc(),
    postgresql_where=col(Content.deleted_at).is_(None),
)
Index(
    "uq_content_sources_raw",
    col(ContentSource.content_id),
    col(ContentSource.source_version_id),
    unique=True,
    postgresql_where=col(ContentSource.normalized_document_id).is_(None),
)
Index(
    "uq_content_sources_parsed",
    col(ContentSource.content_id),
    col(ContentSource.source_version_id),
    col(ContentSource.normalized_document_id),
    unique=True,
    postgresql_where=col(ContentSource.normalized_document_id).is_not(None),
)
Index(
    "ix_content_relations_owner_id_to_content_id",
    col(ContentRelation.owner_id),
    col(ContentRelation.to_content_id),
)
Index(
    "ix_index_jobs_owner_id_content_id",
    col(IndexJob.owner_id),
    col(IndexJob.content_id),
)
Index(
    "ix_content_sources_owner_id_content_id",
    col(ContentSource.owner_id),
    col(ContentSource.content_id),
)
Index(
    "ix_content_sources_owner_id_source_version_id",
    col(ContentSource.owner_id),
    col(ContentSource.source_version_id),
)
Index(
    "ix_content_sources_owner_id_source_version_id_norm_188a75c079",
    col(ContentSource.owner_id),
    col(ContentSource.source_version_id),
    col(ContentSource.normalized_document_id),
)
Index("ix_index_jobs_claim", col(IndexJob.status), col(IndexJob.lease_until))
