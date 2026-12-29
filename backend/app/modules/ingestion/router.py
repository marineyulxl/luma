from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query

from app.api.deps import CurrentUser, SessionDep
from app.modules.ingestion import clips, reader
from app.modules.ingestion.schemas import ClipResult, ConversationClip

router = APIRouter(tags=["ingestion"])


@router.post("/imports/extension", operation_id="save_conversation_clip")
def save_conversation_clip(
    db: SessionDep, user: CurrentUser, body: ConversationClip
) -> ClipResult:
    return clips.save(db, user.id, body)


@router.get("/conversations/messages", operation_id="searchMessages")
def search_messages(
    db: SessionDep,
    user: CurrentUser,
    q: Annotated[str, Query(min_length=1, max_length=255)],
    tag_id: UUID | None = None,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> list[reader.Hit]:
    return reader.search(db, user.id, q, tag_id, offset)


@router.get("/conversations/by-note/{content_id}", operation_id="readConversation")
def read_conversation(
    db: SessionDep, user: CurrentUser, content_id: UUID
) -> list[reader.Fragment]:
    return reader.read(db, user.id, content_id)
