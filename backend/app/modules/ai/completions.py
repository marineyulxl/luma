"""两个供应商共用 Chat Completions 消息格式，调用参数在这里适配。"""

from collections.abc import AsyncIterator, Iterator
from contextlib import asynccontextmanager, contextmanager
from dataclasses import dataclass
from typing import TypedDict

import httpx
from openai import (
    APIConnectionError,
    APIStatusError,
    APITimeoutError,
    AsyncOpenAI,
    AsyncStream,
    OpenAI,
    OpenAIError,
)
from openai.types.chat import (
    ChatCompletion,
    ChatCompletionChunk,
    ChatCompletionMessageParam,
    ChatCompletionToolParam,
)

from app.modules.ai.model import ModelConfig, ModelError


class RequestOptions(TypedDict, total=False):
    max_tokens: int
    max_completion_tokens: int
    extra_body: dict[str, object]


def request_options(config: ModelConfig, limit: int) -> RequestOptions:
    if config.provider == "DeepSeek":
        return {"max_tokens": limit, "extra_body": {"thinking": {"type": "disabled"}}}
    return {"max_completion_tokens": limit}


def isolate_headers(client: AsyncOpenAI | OpenAI, config: ModelConfig) -> None:
    # SDK 默认读取 OPENAI_ORG_ID 和 OPENAI_PROJECT_ID。
    if config.provider != "OpenAI":
        client.organization = None
        client.project = None


@contextmanager
def handle_errors(config: ModelConfig) -> Iterator[None]:
    name = config.provider
    try:
        yield
    except APITimeoutError, httpx.TimeoutException:
        raise ModelError(f"{name} 请求超时，请稍后重试。") from None
    except APIConnectionError, httpx.TransportError:
        raise ModelError(f"无法连接 {name}，请检查网络。") from None
    except APIStatusError as exc:
        reason = {
            401: f"认证失败，请检查 {name.upper()}_API_KEY",
            402: "账户余额不足",
            429: "请求过于频繁，请稍后重试",
            503: "服务繁忙，请稍后重试",
        }.get(exc.status_code, "请求失败")
        raise ModelError(f"{name} {reason}（HTTP {exc.status_code}）。") from None
    except OpenAIError:
        raise ModelError(f"{name} 调用失败，请检查服务配置。") from None
    except ValueError, httpx.DecodingError:
        raise ModelError(f"{name} 响应格式异常。") from None


def ask(question: str, config: ModelConfig) -> ChatCompletion:
    with (
        handle_errors(config),
        OpenAI(
            api_key=config.key.get_secret_value(),
            base_url=config.base_url,
            timeout=30.0,
            max_retries=0,
        ) as client,
    ):
        isolate_headers(client, config)
        reply = client.chat.completions.create(
            model=config.model,
            messages=[{"role": "user", "content": question}],
            stream=False,
            **request_options(config, 128),
        )
    if not isinstance(reply, ChatCompletion) or not reply.choices:
        raise ModelError(f"{config.provider} 未返回有效回答。")
    choice = reply.choices[0]
    if (
        choice.finish_reason != "stop"
        or not choice.message
        or not (choice.message.content or "").strip()
    ):
        raise ModelError(f"{config.provider} 回答为空或未完整生成。")
    return reply


@dataclass
class ChatSession:
    client: AsyncOpenAI
    config: ModelConfig

    async def stream(
        self,
        messages: list[ChatCompletionMessageParam],
        tools: list[ChatCompletionToolParam],
    ) -> AsyncStream[ChatCompletionChunk]:
        return await self.client.chat.completions.create(
            model=self.config.model,
            messages=messages,
            tools=tools,
            stream=True,
            stream_options={"include_usage": True},
            **request_options(self.config, 1024),
        )


@asynccontextmanager
async def open_session(config: ModelConfig) -> AsyncIterator[ChatSession]:
    with handle_errors(config):
        async with AsyncOpenAI(
            api_key=config.key.get_secret_value(),
            base_url=config.base_url,
            timeout=30.0,
            max_retries=0,
        ) as client:
            isolate_headers(client, config)
            yield ChatSession(client, config)
