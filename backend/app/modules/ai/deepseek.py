import os
from collections.abc import Iterator
from contextlib import contextmanager

import httpx
from openai import (
    APIConnectionError,
    APIStatusError,
    APITimeoutError,
    OpenAI,
    OpenAIError,
)
from openai.types.chat import ChatCompletion
from pydantic import SecretStr

MODEL = "deepseek-flash"
BASE_URL = "https://api.deepseek.com"


class DeepSeekError(Exception):
    """可直接展示的错误，不包含凭据和供应商原始响应。"""


def validated_key(api_key: SecretStr | None) -> str:
    key = api_key.get_secret_value().strip() if api_key else ""
    if not key:
        raise DeepSeekError("请在项目根目录 .env 或环境变量中设置 DEEPSEEK_API_KEY。")
    if not key.isascii() or not key.isprintable() or " " in key:
        raise DeepSeekError("DEEPSEEK_API_KEY 格式有误，请检查密钥。")
    # SDK 会自动附加这个环境变量中的请求头，不能转发给另一家服务。
    if os.getenv("OPENAI_CUSTOM_HEADERS"):
        raise DeepSeekError("请在未设置 OPENAI_CUSTOM_HEADERS 的终端运行。")
    return key


@contextmanager
def handle_errors() -> Iterator[None]:
    try:
        yield
    except APITimeoutError, httpx.TimeoutException:
        raise DeepSeekError("DeepSeek 请求超时，请稍后重试。") from None
    except APIConnectionError, httpx.TransportError:
        raise DeepSeekError("无法连接 DeepSeek，请检查网络。") from None
    except APIStatusError as exc:
        reason = {
            401: "认证失败，请检查 DEEPSEEK_API_KEY",
            402: "账户余额不足",
            429: "请求过于频繁，请稍后重试",
            503: "服务繁忙，请稍后重试",
        }.get(exc.status_code, "请求失败")
        raise DeepSeekError(f"DeepSeek {reason}（HTTP {exc.status_code}）。") from None
    except OpenAIError:
        raise DeepSeekError("DeepSeek 调用失败，请检查服务配置。") from None
    except ValueError, httpx.DecodingError:
        raise DeepSeekError("DeepSeek 响应格式异常。") from None


def ask(question: str, api_key: SecretStr | None) -> ChatCompletion:
    key = validated_key(api_key)
    with (
        handle_errors(),
        OpenAI(
            api_key=key,
            base_url=BASE_URL,
            timeout=30.0,
            max_retries=0,
        ) as client,
    ):
        reply = client.chat.completions.create(
            model=MODEL,
            messages=[{"role": "user", "content": question}],
            stream=False,
            max_tokens=128,
            extra_body={"thinking": {"type": "disabled"}},
        )

    if not isinstance(reply, ChatCompletion) or not reply.choices:
        raise DeepSeekError("DeepSeek 未返回有效回答。")
    choice = reply.choices[0]
    if (
        choice.finish_reason != "stop"
        or not choice.message
        or not (choice.message.content or "").strip()
    ):
        raise DeepSeekError("DeepSeek 回答为空或未完整生成。")
    return reply
