"""用后端当前选择的模型验证一次真实调用。"""

import sys

from app.core.config import settings
from app.modules.ai.completions import ask
from app.modules.ai.model import ModelError, resolve_model

QUESTION = "请用一句简短的中文解释大模型中的 Token 是什么。"


def main(*, provider: str | None = None) -> int:
    try:
        config = resolve_model(settings, provider=provider)
        print(f"{config.provider} · {config.model}\n问题：{QUESTION}", flush=True)
        reply = ask(QUESTION, config)
    except ModelError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    print(f"回答：{reply.choices[0].message.content}")
    usage = reply.usage
    if usage is None:
        print(f"{config.provider} 未返回 Token 用量。")
    else:
        print(
            f"Token 用量：输入 {usage.prompt_tokens}，"
            f"输出 {usage.completion_tokens}，合计 {usage.total_tokens}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
