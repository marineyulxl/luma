from datetime import datetime
from uuid import UUID

from sqlalchemy import Text
from sqlalchemy import select as sql_select
from sqlmodel import Session, col, select

from app.api.schemas import ApiError
from app.core.schemas import ApiModel
from app.modules.content.models import Content
from app.modules.ingestion.schemas import Layout
from app.modules.organization.models import ContentTag

from .models import Conversation, ImportItem, SourceVersion
from .models import ConversationMessage as Message


class Hit(ApiModel):
    note_id: UUID
    title: str
    message_id: UUID
    role: str
    excerpt: str


class Turn(ApiModel):
    html: str | None = None
    layout: Layout | None = None
    id: UUID
    role: str
    text: str
    occurred_at: datetime | None
    gap: bool
    missing_media: bool
    external_id: str | None
    parent_id: str | None


class Fragment(ApiModel):
    id: UUID
    title: str
    platform: str
    captured_at: datetime
    messages: list[Turn]


def file_snapshot(db: Session, owner: UUID, note: UUID) -> str | None:
    field = col(SourceVersion.metadata_json).op("->>", return_type=Text())("html")
    return db.execute(
        sql_select(field)
        .select_from(ImportItem)
        .join(SourceVersion, col(SourceVersion.id) == col(ImportItem.source_version_id))
        .where(
            col(ImportItem.owner_id) == owner,
            col(ImportItem.content_id) == note,
            col(SourceVersion.owner_id) == owner,
            field.is_not(None),
        )
        .limit(1)
    ).scalar_one_or_none()


def has_conversation(db: Session, owner: UUID, note: UUID) -> bool:
    return (
        db.exec(
            select(col(Conversation.id))
            .join(ImportItem, col(ImportItem.id) == col(Conversation.import_item_id))
            .where(
                col(ImportItem.owner_id) == owner,
                col(Conversation.owner_id) == owner,
                col(ImportItem.content_id) == note,
            )
            .limit(1)
        ).first()
        is not None
    )


def search(
    db: Session, owner: UUID, q: str, tag: UUID | None, offset: int
) -> list[Hit]:
    body = col(Message.body).op("->>", return_type=Text())("text")
    query = (
        sql_select(
            col(Content.id),
            col(Content.title),
            col(Message.id),
            col(Message.role),
            body,
        )
        .select_from(Content)
        .join(ImportItem, col(ImportItem.content_id) == col(Content.id))
        .join(Conversation, col(Conversation.import_item_id) == col(ImportItem.id))
        .join(Message, col(Message.conversation_id) == col(Conversation.id))
        .where(
            col(Content.owner_id) == owner,
            col(Content.deleted_at).is_(None),
            col(ImportItem.owner_id) == owner,
            col(Conversation.owner_id) == owner,
            col(Message.owner_id) == owner,
            body.icontains(q, autoescape=True),
        )
    )
    if tag:
        query = query.join(
            ContentTag, col(ContentTag.content_id) == col(Content.id)
        ).where(col(ContentTag.owner_id) == owner, col(ContentTag.tag_id) == tag)
    rows = db.execute(
        query.order_by(
            col(Content.updated_at).desc(),
            col(Content.id),
            col(Conversation.created_at),
            col(Conversation.id),
            col(Message.sequence),
        )
        .offset(offset)
        .limit(10)
    )
    hits = []
    for note, title, mid, role, text in rows:
        start = max(0, text.lower().find(q.lower()) - 32)
        hits.append(
            Hit(
                note_id=note,
                title=title,
                message_id=mid,
                role=role,
                excerpt=("…" if start else "") + text[start : start + 320],
            )
        )
    return hits


def read(db: Session, owner: UUID, note: UUID) -> list[Fragment]:
    rows = db.exec(
        select(Conversation, SourceVersion, Message)
        .select_from(Content)
        .join(ImportItem, col(ImportItem.content_id) == col(Content.id))
        .join(Conversation, col(Conversation.import_item_id) == col(ImportItem.id))
        .join(
            SourceVersion, col(SourceVersion.id) == col(Conversation.source_version_id)
        )
        .join(Message, col(Message.conversation_id) == col(Conversation.id))
        .where(
            col(Content.id) == note,
            col(Content.owner_id) == owner,
            col(Content.deleted_at).is_(None),
            col(ImportItem.owner_id) == owner,
            col(Conversation.owner_id) == owner,
            col(SourceVersion.owner_id) == owner,
            col(Message.owner_id) == owner,
        )
        .order_by(
            col(SourceVersion.captured_at), col(Conversation.id), col(Message.sequence)
        )
    )
    fragments: dict[UUID, Fragment] = {}
    for conversation, version, message in rows:
        if conversation.id not in fragments:
            fragments[conversation.id] = Fragment(
                id=conversation.id,
                title=conversation.title,
                platform=conversation.platform,
                captured_at=version.captured_at,
                messages=[],
            )
        meta = version.metadata_json
        gaps = meta.get("gaps") if isinstance(meta, dict) else None
        body = message.body if isinstance(message.body, dict) else {}
        fragments[conversation.id].messages.append(
            Turn(
                id=message.id,
                role=message.role,
                html=body.get("html"),
                layout=body.get("layout"),
                text=body.get("text", ""),
                occurred_at=message.occurred_at,
                gap=isinstance(gaps, list) and message.sequence in gaps,
                missing_media=bool(body.get("missing_media")),
                external_id=message.external_message_id,
                parent_id=message.parent_external_id,
            )
        )
    if not fragments:
        raise ApiError(404, "not_found", "对话不存在")
    return list(fragments.values())
