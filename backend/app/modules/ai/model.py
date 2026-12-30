"""服务端选定供应商，每轮使用同一份不可变配置。"""

import os
import re
from dataclasses import dataclass, field
from typing import Literal

from pydantic import SecretStr

from app.core.config import Settings


class ModelError(Exception):
    """可直接展示的错误，不包含凭据和供应商原始响应。"""


@dataclass(frozen=True)
class ModelConfig:
    provider: Literal["DeepSeek", "OpenAI"]
    model: str
    key: SecretStr = field(repr=False)

    @property
    def base_url(self) -> str:
        if self.provider == "DeepSeek":
            return "https://api.deepseek.com"
        return "https://api.openai.com/v1"


def validated_key(api_key: SecretStr | None, variable: str) -> SecretStr:
    key = api_key.get_secret_value().strip() if api_key else ""
    if not key:
        raise ModelError(f"请在项目根目录 .env 或环境变量中设置 {variable}。")
    if not key.isascii() or not key.isprintable() or " " in key:
        raise ModelError(f"{variable} 格式有误，请检查密钥。")
    # SDK 会自动附加环境中的自定义请求头，禁止覆盖认证或跨供应商转发。
    if os.getenv("OPENAI_CUSTOM_HEADERS"):
        raise ModelError("请在未设置 OPENAI_CUSTOM_HEADERS 的终端运行。")
    return SecretStr(key)


def resolve_model(settings: Settings, *, provider: str | None = None) -> ModelConfig:
    # 延迟到实际使用时校验，AI 配置错误不影响笔记功能。
    selected = (settings.AI_PROVIDER if provider is None else provider).strip().lower()
    label: Literal["DeepSeek", "OpenAI"]
    if selected == "deepseek":
        label = "DeepSeek"
        model = settings.DEEPSEEK_MODEL.strip()
        key = settings.DEEPSEEK_API_KEY
    elif selected == "openai":
        label = "OpenAI"
        model = settings.OPENAI_MODEL.strip()
        key = settings.OPENAI_API_KEY
    else:
        raise ModelError("AI_PROVIDER 仅支持 deepseek 或 openai。")
    if not re.fullmatch(r"[A-Za-z0-9][A-Za-z0-9._:-]{0,199}", model):
        raise ModelError(f"请设置有效的 {selected.upper()}_MODEL 模型名。")
    return ModelConfig(label, model, validated_key(key, f"{selected.upper()}_API_KEY"))
