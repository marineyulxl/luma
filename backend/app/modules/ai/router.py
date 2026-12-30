from collections.abc import AsyncIterator
from contextlib import aclosing
from typing import Annotated

from fastapi import APIRouter, Depends, Response
from fastapi.sse import EventSourceResponse, ServerSentEvent

from app.api.deps import get_current_active_superuser
from app.api.schemas import ApiError, ErrorResponse
from app.core.config import settings
from app.modules.ai.agent import chat
from app.modules.ai.model import ModelConfig, ModelError, resolve_model
from app.modules.ai.schemas import ChatRequest

router = APIRouter(prefix="/ai", tags=["ai"])


def get_model(response: Response) -> ModelConfig:
    response.headers["Cache-Control"] = "no-store"
    try:
        return resolve_model(settings)
    except ModelError as exc:
        raise ApiError(503, "ai_unavailable", str(exc)) from None


@router.post(
    "/chat/stream",
    response_class=EventSourceResponse,
    dependencies=[Depends(get_current_active_superuser)],
    responses={503: {"model": ErrorResponse}},
)
async def stream_chat(
    request: ChatRequest, config: Annotated[ModelConfig, Depends(get_model)]
) -> AsyncIterator[ServerSentEvent]:
    """仅开发环境。问题和所附历史将发给后端配置的模型供应商，工具只读取公开样例。"""
    try:
        async with aclosing(chat(request, config)) as events:
            async for event in events:
                yield ServerSentEvent(event=event.kind, data=event.data)
    except ModelError as exc:
        yield ServerSentEvent(event="error", data={"message": str(exc)})
