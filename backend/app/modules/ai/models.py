from datetime import datetime
from typing import Any
from uuid import UUID

from sqlalchemy import DateTime, Index
from sqlalchemy.dialects.postgresql import JSONB
from sqlmodel import Field, SQLModel

from app.core.time import get_datetime_utc


class ChatThread(SQLModel, table=True):
    __tablename__ = "ai_threads"
    __table_args__ = (Index("ix_ai_threads_owner_updated", "owner_id", "updated_at"),)

    id: UUID = Field(primary_key=True)
    owner_id: UUID = Field(foreign_key="user.id", ondelete="CASCADE")
    title: str = Field(max_length=100)
    head_id: str = Field(max_length=128)
    updated_at: datetime = Field(
        default_factory=get_datetime_utc, sa_type=DateTime(timezone=True)
    )


class ChatMessage(SQLModel, table=True):
    __tablename__ = "ai_messages"

    thread_id: UUID = Field(
        foreign_key="ai_threads.id", ondelete="CASCADE", primary_key=True
    )
    id: str = Field(primary_key=True, max_length=128)
    parent_id: str | None = Field(max_length=128)
    body: dict[str, Any] = Field(sa_type=JSONB)
    created_at: datetime = Field(
        default_factory=get_datetime_utc, sa_type=DateTime(timezone=True)
    )
