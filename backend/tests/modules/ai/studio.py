"""Scripted agent for Studio tests. Keep real authentication and HTTP streaming."""

import asyncio
from collections.abc import AsyncIterator

from app.modules.ai.agent import Event
from app.modules.ai.model import ModelConfig, ModelError
from app.modules.ai.schemas import ChatRequest


async def sample_chat(
    request: ChatRequest, _config: ModelConfig
) -> AsyncIterator[Event]:
    yield Event("step", {"step": 1})
    yield Event("delta", {"text": "查询中"})
    if request.question == "停止测试":
        await asyncio.Event().wait()
    if request.question == "失败测试":
        raise ModelError("样例服务繁忙")
    yield Event("usage", {"input": 4, "output": 1, "total": 5})
    yield Event("tool", {"name": "search_notes", "status": "hit"})
    yield Event("step", {"step": 2})
    yield Event("delta", {"text": "**青竹"})
    yield Event("delta", {"text": f"书屋**，历史 {len(request.history)} 轮"})
    yield Event("usage", {"input": 7, "output": 2, "total": 9})
    yield Event("done", {"reason": "stop"})
