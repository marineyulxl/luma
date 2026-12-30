import argparse
import asyncio
import sys
from contextlib import aclosing

from pydantic import ValidationError

from app.core.config import settings
from app.modules.ai.agent import chat
from app.modules.ai.model import ModelConfig, ModelError, resolve_model
from app.modules.ai.schemas import MAX_HISTORY, ChatRequest, Turn

DEMO = (
    "请记住本次活动叫星桥读书会。只回复活动名称。",
    "刚才的活动在哪里集合，入场暗号是什么？请搜索样例笔记后回答。",
)


async def ask_turn(request: ChatRequest, config: ModelConfig) -> Turn:
    answer = ""
    async with aclosing(chat(request, config)) as events:
        async for event in events:
            data = event.data
            if event.kind == "step":
                answer = ""
                print(f"第 {data['step']} 步 > ", end="", flush=True)
            elif event.kind == "delta":
                text = str(data["text"])
                answer += text
                print(text, end="", flush=True)
            elif event.kind == "usage":
                print()
                if data["total"] is None:
                    print("未返回 Token 用量。")
                else:
                    print(
                        f"Token 用量：输入 {data['input']}，输出 {data['output']}，合计 {data['total']}"
                    )
            elif event.kind == "tool":
                print(f"工具 {data['name']} → {data['status']}")
            elif event.kind == "done":
                print("本轮完成。")
                return Turn(question=request.question, answer=answer)
    raise ModelError("对话意外中断。")


def main(*, demo: bool) -> int:
    try:
        config = resolve_model(settings)
    except ModelError as exc:
        print(str(exc), file=sys.stderr)
        return 1
    print(
        f"问题和最近 {MAX_HISTORY} 轮问答将发给 {config.provider}（{config.model}），可能计费。仅输入公开练习材料。"
    )
    if not demo:
        print("/new 清空上下文，/exit 退出，生成时按 Ctrl+C 停止本轮。")
    history: list[Turn] = []
    examples = iter(DEMO)
    while True:
        try:
            if demo:
                question = next(examples, "")
                if not question:
                    return 0
                print(f"你 > {question}")
            else:
                question = input("你 > ").strip()
        except EOFError, KeyboardInterrupt:
            return 0
        if question == "/exit":
            return 0
        if question == "/new":
            history.clear()
            print("已开始新对话。")
            continue
        if not question:
            continue
        try:
            request = ChatRequest(question=question, history=history)
            turn = asyncio.run(ask_turn(request, config))
        except KeyboardInterrupt:
            print("\n已取消，本轮未加入历史。")
            if demo:
                return 130
        except ValidationError:
            print(
                "问答超出长度限制，问题最多 2000 字符，回答最多 8192 字符。",
                file=sys.stderr,
            )
            if demo:
                return 1
        except ModelError as exc:
            print(f"\n{exc}", file=sys.stderr)
            if demo:
                return 1
        else:
            history = [*history, turn][-MAX_HISTORY:]


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="运行流式对话与样例搜索")
    parser.add_argument(
        "--demo", action="store_true", help="使用两条固定的公开问题演示"
    )
    sys.exit(main(demo=parser.parse_args().demo))
