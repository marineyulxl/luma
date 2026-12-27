from fastapi import APIRouter

from app.api.deps import CurrentUser, SessionDep
from app.modules.ingestion import clips
from app.modules.ingestion.schemas import ClipResult, ConversationClip

router = APIRouter(tags=["ingestion"])


@router.post("/imports/extension", operation_id="save_conversation_clip")
def save_conversation_clip(
    db: SessionDep, user: CurrentUser, body: ConversationClip
) -> ClipResult:
    return clips.save(db, user.id, body)
