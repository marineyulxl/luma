from collections.abc import AsyncIterator
from contextlib import aclosing
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, Response
from fastapi.sse import EventSourceResponse, ServerSentEvent

from app.api.deps import SessionDep, get_current_active_superuser
from app.api.schemas import ApiError, ErrorResponse
from app.core.config import settings
from app.modules.accounts.models import User
from app.modules.ai import history
from app.modules.ai.agent import chat
from app.modules.ai.model import ModelConfig, ModelError, resolve_model
from app.modules.ai.notes import preview_note
from app.modules.ai.schemas import ChatRequest, NotePreview, StreamRequest

router = APIRouter(prefix="/ai", tags=["ai"])


def get_model(response: Response) -> ModelConfig:
    response.headers["Cache-Control"] = "no-store"
    try:
        return resolve_model(settings)
    except ModelError as exc:
        raise ApiError(503, "ai_unavailable", str(exc)) from None


Superuser = Annotated[User, Depends(get_current_active_superuser)]
Model = Annotated[ModelConfig, Depends(get_model)]


@router.get("/chat/notes/{note_id}/preview")
def note_preview(
    note_id: UUID, db: SessionDep, user: Superuser, config: Model
) -> NotePreview:
    """预览仅在 Studio 和灵脑后端之间传递，不调用模型。"""
    return preview_note(db, user.id, note_id, config)


def prepare_chat(
    request: StreamRequest,
    db: SessionDep,
    user: Superuser,
    config: Model,
    response: Response,
) -> ChatRequest:
    # 在 SSE 返回 200 之前完成授权检查。不要在异步生成器中访问同步数据库。
    response.headers["x-vercel-ai-ui-message-stream"] = "v1"
    response.headers["X-Accel-Buffering"] = "no"
    note = request.note
    if note is None:
        return request.to_chat()
    if len(request.messages) != 1:
        raise ApiError(422, "invalid_context", "引用笔记时只能发送本轮问题")
    preview = preview_note(db, user.id, note.note_id, config)
    if (note.version, note.provider, note.model) != (
        preview.version,
        preview.provider,
        preview.model,
    ):
        raise ApiError(409, "preview_changed", "笔记或模型已变化，请重新预览")
    return request.to_chat(preview.text)


@router.post(
    "/chat/stream",
    response_class=EventSourceResponse,
    responses={code: {"model": ErrorResponse} for code in (404, 409, 503)},
)
async def stream_chat(
    request: Annotated[ChatRequest, Depends(prepare_chat)], config: Model
) -> AsyncIterator[ServerSentEvent]:
    """仅开发环境。发送普通问答或经确认的单轮笔记问答。"""
    part = ""
    try:
        async with aclosing(chat(request, config)) as events:
            async for event in events:
                if event.kind == "step":
                    # 工具调用前的过渡文字不属于最终回答。
                    if part:
                        yield ServerSentEvent(data={"type": "reset-step"})
                    part = str(event.data["step"])
                    yield ServerSentEvent(data={"type": "start-step"})
                    yield ServerSentEvent(data={"type": "text-start", "id": part})
                elif event.kind == "delta":
                    yield ServerSentEvent(
                        data={
                            "type": "text-delta",
                            "id": part,
                            "delta": event.data["text"],
                        }
                    )
                elif event.kind in {"usage", "tool"}:
                    yield ServerSentEvent(
                        data={"type": f"data-{event.kind}", "data": event.data}
                    )
                elif event.kind == "done":
                    yield ServerSentEvent(data={"type": "text-end", "id": part})
                    yield ServerSentEvent(data={"type": "finish-step"})
                    yield ServerSentEvent(
                        data={"type": "finish", "finishReason": "stop"}
                    )
    except ModelError as exc:
        yield ServerSentEvent(data={"type": "error", "errorText": str(exc)})
    yield ServerSentEvent(raw_data="[DONE]")


def private_response(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"


threads = APIRouter(prefix="/chat/threads", dependencies=[Depends(private_response)])


@threads.get("")
def list_threads(db: SessionDep, user: Superuser) -> list[history.Summary]:
    return history.list_threads(db, user.id)


@threads.get("/{thread_id}")
def read_thread(thread_id: UUID, db: SessionDep, user: Superuser) -> history.History:
    return history.read_thread(db, user.id, thread_id)


@threads.post("/{thread_id}/messages")
def append_message(
    thread_id: UUID, data: history.AppendMessage, db: SessionDep, user: Superuser
) -> history.Summary:
    return history.append_message(db, user.id, thread_id, data)


router.include_router(threads)
