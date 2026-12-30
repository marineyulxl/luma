"""本轮只允许模型接触用户预览过的正文。"""

from uuid import UUID

from sqlmodel import Session, col, func, select

from app.api.schemas import ApiError
from app.modules.ai.model import ModelConfig
from app.modules.ai.schemas import MAX_NOTE, NotePreview
from app.modules.content.models import Content, ContentBody
from app.modules.ingestion.reader import has_conversation


def preview_note(
    db: Session, owner: UUID, note_id: UUID, config: ModelConfig
) -> NotePreview:
    # 同一查询取版本与正文，避免将新内容配到旧版本。
    row = db.exec(
        select(
            Content.version,
            Content.title,
            func.substr(ContentBody.plain_text, 1, MAX_NOTE + 1),
        )
        .join(ContentBody, col(ContentBody.content_id) == Content.id)
        .where(
            Content.id == note_id,
            Content.owner_id == owner,
            ContentBody.owner_id == owner,
            col(Content.deleted_at).is_(None),
        )
    ).first()
    if row is None:
        raise ApiError(404, "not_found", "笔记不存在")
    version, title, body = row
    text = str(body)[:MAX_NOTE]
    if not text.strip() or has_conversation(db, owner, note_id):
        raise ApiError(422, "note_unavailable", "请选择有文字正文的非对话笔记")
    return NotePreview(
        note_id=note_id,
        version=version,
        provider=config.provider,
        model=config.model,
        title=title,
        text=text,
        truncated=len(body) > MAX_NOTE,
    )
