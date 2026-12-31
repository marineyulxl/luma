"""个人对话记录。历史接口不依赖模型配置，也不调用模型。"""

from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, StringConstraints
from sqlalchemy.dialects.postgresql import insert
from sqlmodel import Session, col, select

from app.api.schemas import ApiError
from app.core.time import get_datetime_utc
from app.modules.ai.models import ChatMessage, ChatThread
from app.modules.ai.schemas import MAX_QUESTION

MessageId = Annotated[
    str, StringConstraints(min_length=1, max_length=128, pattern=r"^[a-zA-Z0-9_-]+$")
]


class QuestionBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["user"]
    text: str = Field(min_length=1, max_length=MAX_QUESTION, pattern=r"\S")
    # 只保留引用标识，不保存预览、确认凭据或工具参数。
    note_title: str | None = Field(default=None, min_length=1, max_length=2000)


class Usage(BaseModel):
    model_config = ConfigDict(extra="forbid")
    input: int | None
    output: int | None
    total: int | None


class AnswerBody(BaseModel):
    model_config = ConfigDict(extra="forbid")
    role: Literal["assistant"]
    text: str = Field(max_length=1_000_000)
    status: Literal["complete", "cancelled", "error"]
    tools: list[Literal["hit", "empty", "error"]] = Field(
        default_factory=list, max_length=256
    )
    usage: list[Usage] = Field(default_factory=list, max_length=4)


class Message(BaseModel):
    model_config = ConfigDict(extra="forbid")
    id: MessageId
    parent_id: MessageId | None
    body: QuestionBody | AnswerBody = Field(discriminator="role")


class AppendMessage(Message):
    expected_head: MessageId | None


class SavedMessage(Message):
    created_at: datetime


class Summary(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: UUID
    title: str
    updated_at: datetime


class History(BaseModel):
    head_id: str
    messages: list[SavedMessage]


def list_threads(db: Session, owner: UUID) -> list[Summary]:
    rows = db.exec(
        select(ChatThread)
        .where(ChatThread.owner_id == owner)
        .order_by(col(ChatThread.updated_at).desc(), col(ChatThread.id))
    )
    return [Summary.model_validate(row) for row in rows]


def read_thread(db: Session, owner: UUID, thread_id: UUID) -> History:
    thread = db.exec(
        select(ChatThread)
        .where(ChatThread.id == thread_id, ChatThread.owner_id == owner)
        .with_for_update(read=True)
    ).first()
    if thread is None:
        raise ApiError(404, "not_found", "对话不存在")
    rows = db.exec(
        select(ChatMessage)
        .where(ChatMessage.thread_id == thread_id)
        .order_by(col(ChatMessage.created_at), col(ChatMessage.id))
    )
    return History(
        head_id=thread.head_id,
        messages=[
            SavedMessage.model_validate(row, from_attributes=True) for row in rows
        ],
    )


def append_message(
    db: Session, owner: UUID, thread_id: UUID, data: AppendMessage
) -> Summary:
    conflict = ApiError(409, "chat_changed", "对话已变化，请重新加载")
    if data.expected_head is None:
        if data.parent_id is not None or data.body.role != "user":
            raise conflict
        # 首条提问与会话在同一事务内创建。重复提交仍走下面的内容核对。
        db.exec(
            insert(ChatThread)
            .values(
                id=thread_id,
                owner_id=owner,
                title=data.body.text.strip()[:100],
                head_id=data.id,
                updated_at=get_datetime_utc(),
            )
            .on_conflict_do_nothing()
        )
    thread = db.exec(
        select(ChatThread)
        .where(ChatThread.id == thread_id, ChatThread.owner_id == owner)
        .with_for_update()
    ).first()
    if thread is None:
        raise ApiError(404, "not_found", "对话不存在")
    body = data.body.model_dump()
    existing = db.get(ChatMessage, (thread_id, data.id))
    if existing is not None:
        if existing.parent_id != data.parent_id or existing.body != body:
            raise conflict
        return Summary.model_validate(thread)
    if data.expected_head is None:
        if thread.head_id != data.id:
            raise conflict
    else:
        if thread.head_id != data.expected_head:
            raise conflict
        head = db.get(ChatMessage, (thread_id, thread.head_id))
        if head is None:
            raise conflict
        # 重新生成只允许从最后一条回答的原问题分叉。
        if data.body.role == "assistant":
            question_id = (
                head.parent_id if head.body["role"] == "assistant" else head.id
            )
            if data.parent_id != question_id:
                raise conflict
        elif data.parent_id != head.id:
            raise conflict
    db.add(
        ChatMessage(
            thread_id=thread_id, id=data.id, parent_id=data.parent_id, body=body
        )
    )
    thread.head_id = data.id
    thread.updated_at = get_datetime_utc()
    result = Summary.model_validate(thread)
    db.commit()
    return result
