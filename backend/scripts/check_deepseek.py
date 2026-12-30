"""在 backend 运行 uv run python -m scripts.check_deepseek，验证一次真实调用。"""

import sys

from app.core.config import settings
from app.modules.ai.deepseek import MODEL, DeepSeekError, ask

QUESTION = "请用一句简短的中文解释大模型中的 Token 是什么。"


def main() -> int:
    print(f"DeepSeek · {MODEL}\n问题：{QUESTION}", flush=True)
    try:
        reply = ask(QUESTION, settings.DEEPSEEK_API_KEY)
    except DeepSeekError as exc:
        print(str(exc), file=sys.stderr)
        return 1

    print(f"回答：{reply.choices[0].message.content}")
    usage = reply.usage
    if usage is None:
        print("DeepSeek 未返回 Token 用量。")
    else:
        print(
            f"Token 用量：输入 {usage.prompt_tokens}，"
            f"输出 {usage.completion_tokens}，合计 {usage.total_tokens}"
        )
    return 0


if __name__ == "__main__":
    sys.exit(main())
