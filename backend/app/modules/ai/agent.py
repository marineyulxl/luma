from collections.abc import AsyncGenerator
from dataclasses import dataclass, field

from openai import AsyncOpenAI
from openai.types.chat import (
    ChatCompletionChunk,
    ChatCompletionMessageFunctionToolCallParam,
    ChatCompletionMessageParam,
)
from pydantic import SecretStr

from app.modules.ai.deepseek import (
    BASE_URL,
    MODEL,
    DeepSeekError,
    handle_errors,
    validated_key,
)
from app.modules.ai.schemas import ChatRequest
from app.modules.ai.tools import SEARCH_TOOL, run_tool

MAX_STEPS = 4
SYSTEM = (
    "用简短中文回答。普通问题直接回答。涉及样例笔记时，调用 search_notes，"
    "只用活动名等简短关键词。仅依据查询结果回答，空结果或错误要如实说明，不要重复相同查询。"
)


@dataclass
class Event:
    kind: str
    data: dict[str, str | int | None]


def build_messages(request: ChatRequest) -> list[ChatCompletionMessageParam]:
    messages: list[ChatCompletionMessageParam] = [{"role": "system", "content": SYSTEM}]
    for turn in request.history:
        messages.append({"role": "user", "content": turn.question})
        messages.append({"role": "assistant", "content": turn.answer})
    messages.append({"role": "user", "content": request.question})
    return messages


@dataclass
class Step:
    text: str = ""
    calls: dict[int, ChatCompletionMessageFunctionToolCallParam] = field(
        default_factory=dict
    )
    finish: str | None = None

    def add(self, chunk: ChatCompletionChunk) -> str:
        if not chunk.choices:
            return ""  # 用量通常单独占一帧
        choice = chunk.choices[0]
        if self.finish or not choice.delta:
            raise DeepSeekError("DeepSeek 返回了异常的流式片段。")
        delta = choice.delta
        self.text += delta.content or ""
        for fragment in delta.tool_calls or []:
            call = self.calls.setdefault(
                fragment.index,
                {
                    "id": "",
                    "type": "function",
                    "function": {"name": "", "arguments": ""},
                },
            )
            if fragment.id:
                call["id"] = fragment.id
            if fragment.function:
                call["function"]["name"] += fragment.function.name or ""
                call["function"]["arguments"] += fragment.function.arguments or ""
        self.finish = choice.finish_reason
        return delta.content or ""

    def completed_calls(self) -> list[ChatCompletionMessageFunctionToolCallParam]:
        if self.finish == "stop" and self.text.strip() and not self.calls:
            return []
        if self.finish != "tool_calls" or not self.calls:
            raise DeepSeekError("DeepSeek 回答为空或未完整生成。")
        calls = [self.calls[i] for i in sorted(self.calls)]
        ids = {call["id"] for call in calls}
        if "" in ids or len(ids) != len(calls):
            raise DeepSeekError("工具调用编号缺失或重复。")
        return calls


async def chat(
    request: ChatRequest, api_key: SecretStr | None
) -> AsyncGenerator[Event]:
    messages = build_messages(request)
    key = validated_key(api_key)
    with handle_errors():
        async with AsyncOpenAI(
            api_key=key, base_url=BASE_URL, timeout=30.0, max_retries=0
        ) as client:
            for number in range(1, MAX_STEPS + 1):
                yield Event("step", {"step": number})
                step = Step()
                stream = await client.chat.completions.create(
                    model=MODEL,
                    messages=messages,
                    tools=[SEARCH_TOOL],
                    stream=True,
                    stream_options={"include_usage": True},
                    max_tokens=1024,
                    extra_body={"thinking": {"type": "disabled"}},
                )
                usage = None
                async with stream:
                    async for chunk in stream:
                        if text := step.add(chunk):
                            yield Event("delta", {"text": text})
                        if chunk.usage:
                            usage = chunk.usage
                yield Event(
                    "usage",
                    {
                        "input": usage.prompt_tokens if usage else None,
                        "output": usage.completion_tokens if usage else None,
                        "total": usage.total_tokens if usage else None,
                    },
                )
                calls = step.completed_calls()
                if not calls:
                    yield Event("done", {"reason": "stop"})
                    return
                if number == MAX_STEPS:
                    raise DeepSeekError(f"已达到 {MAX_STEPS} 步上限，停止调用。")

                messages.append(
                    {
                        "role": "assistant",
                        "content": step.text or None,
                        "tool_calls": calls,
                    }
                )
                for call in calls:
                    function = call["function"]
                    result = run_tool(function["name"], function["arguments"])
                    messages.append(
                        {
                            "role": "tool",
                            "tool_call_id": call["id"],
                            "content": result.content,
                        }
                    )
                    yield Event(
                        "tool", {"name": function["name"], "status": result.status}
                    )
