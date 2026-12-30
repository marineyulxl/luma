from collections.abc import AsyncIterator
from contextlib import aclosing

from fastapi import APIRouter, Depends, Response
from fastapi.sse import EventSourceResponse, ServerSentEvent

from app.api.deps import get_current_active_superuser
from app.api.schemas import ApiError, ErrorResponse
from app.core.config import settings
from app.modules.ai.agent import chat
from app.modules.ai.deepseek import DeepSeekError, validated_key
from app.modules.ai.schemas import ChatRequest

router = APIRouter(prefix="/ai", tags=["ai"])


def check_config(response: Response) -> None:
    response.headers["Cache-Control"] = "no-store"
    try:
        validated_key(settings.DEEPSEEK_API_KEY)
    except DeepSeekError as exc:
        raise ApiError(503, "ai_unavailable", str(exc)) from None


@router.post(
    "/chat/stream",
    response_class=EventSourceResponse,
    dependencies=[Depends(get_current_active_superuser), Depends(check_config)],
    responses={503: {"model": ErrorResponse}},
)
async def stream_chat(request: ChatRequest) -> AsyncIterator[ServerSentEvent]:
    """仅开发环境。问题和所附历史将发给 DeepSeek，工具只读取公开样例。"""
    try:
        async with aclosing(chat(request, settings.DEEPSEEK_API_KEY)) as events:
            async for event in events:
                yield ServerSentEvent(event=event.kind, data=event.data)
    except DeepSeekError as exc:
        yield ServerSentEvent(event="error", data={"message": str(exc)})
