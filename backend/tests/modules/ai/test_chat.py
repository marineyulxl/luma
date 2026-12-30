import asyncio
import json
from collections.abc import AsyncIterator
from typing import Any

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr
from starlette.types import Message

from app.api.deps import get_current_user, get_db
from app.core.config import settings
from app.main import app
from app.modules.accounts.models import User
from app.modules.ai import tools
from app.modules.ai.agent import MAX_STEPS
from app.modules.ai.schemas import MAX_HISTORY
from scripts import chat

URL = f"{settings.API_V1_STR}/ai/chat/stream"
QUESTION = {"question": "搜索样例笔记"}
KEY = "fake-key-for-tests"


def frame(
    text: str = "",
    *,
    calls: list[dict[str, Any]] | None = None,
    finish: str | None = None,
) -> str:
    delta: dict[str, Any] = {"content": text}
    if calls:
        delta["tool_calls"] = calls
    choice = {"index": 0, "delta": delta, "finish_reason": finish}
    return "data: " + json.dumps({"choices": [choice]}) + "\n\n"


def call(index: int, args: str, name: str = "search_notes") -> dict[str, Any]:
    return {
        "index": index,
        "id": f"call_{index}",
        "type": "function",
        "function": {"name": name, "arguments": args},
    }


def reply(*frames: str) -> httpx.Response:
    return httpx.Response(
        200,
        headers={"content-type": "text/event-stream"},
        text="".join(frames) + "data: [DONE]\n\n",
    )


class Model:
    def __init__(self) -> None:
        self.requests: list[dict[str, Any]] = []
        self.responses: list[httpx.Response] = []


@pytest.fixture
def model(monkeypatch: pytest.MonkeyPatch) -> Model:
    model = Model()
    monkeypatch.setattr(settings, "DEEPSEEK_API_KEY", SecretStr(KEY))
    monkeypatch.delenv("OPENAI_CUSTOM_HEADERS", raising=False)
    monkeypatch.setitem(app.dependency_overrides, get_db, lambda: None)
    monkeypatch.setitem(
        app.dependency_overrides,
        get_current_user,
        lambda: User(is_superuser=True, hashed_password="unused"),
    )

    async def send(
        _client: httpx.AsyncClient, request: httpx.Request, **_kwargs: object
    ) -> httpx.Response:
        assert request.url == "https://api.deepseek.com/chat/completions"
        assert request.headers["authorization"] == f"Bearer {KEY}"
        model.requests.append(json.loads(request.content))
        response = model.responses.pop(0)
        response.request = request
        return response

    monkeypatch.setattr(httpx.AsyncClient, "send", send)
    return model


def post(body: dict[str, Any] = QUESTION) -> list[tuple[str, dict[str, Any]]]:
    with TestClient(app) as client:
        res = client.post(URL, json=body)
    assert res.status_code == 200
    assert res.headers["content-type"].startswith("text/event-stream")
    assert "no-store" in res.headers["cache-control"]
    assert KEY not in res.text
    events = []
    for block in res.text.strip().splitlines():
        if block.startswith("event: "):
            kind = block.removeprefix("event: ")
        elif block.startswith("data: "):
            events.append((kind, json.loads(block.removeprefix("data: "))))
    return events


def test_stream_order_usage_and_history(model: Model) -> None:
    model.responses.append(
        reply(
            frame("你"),
            frame("好\n"),
            frame(finish="stop"),
            'data: {"choices":[],"usage":{"prompt_tokens":7,"completion_tokens":2,"total_tokens":9}}\n\n',
        )
    )
    history = [{"question": "甲", "answer": "乙"}, {"question": "丙", "answer": "丁"}]
    assert post({"history": history, "question": "戊"}) == [
        ("step", {"step": 1}),
        ("delta", {"text": "你"}),
        ("delta", {"text": "好\n"}),
        ("usage", {"input": 7, "output": 2, "total": 9}),
        ("done", {"reason": "stop"}),
    ]
    (body,) = model.requests
    assert body["stream"] and body["stream_options"]["include_usage"]
    assert [t["function"]["name"] for t in body["tools"]] == ["search_notes"]
    assert [m["role"] for m in body["messages"]] == [
        "system",
        "user",
        "assistant",
        "user",
        "assistant",
        "user",
    ]
    assert [m["content"] for m in body["messages"][1:]] == list("甲乙丙丁戊")


def test_interleaved_calls_and_matching_results(model: Model) -> None:
    model.responses.extend(
        [
            reply(
                frame(
                    "我查一下",
                    calls=[call(0, '{"query":"星'), call(1, '{"query":"不存在')],
                ),
                frame(
                    calls=[
                        {"index": 1, "function": {"arguments": '"}'}},
                        {"index": 0, "function": {"arguments": '桥"}'}},
                    ],
                    finish="tool_calls",
                ),
            ),
            reply(frame("青竹书屋", finish="stop")),
        ]
    )
    events = post()
    assert [data["status"] for event, data in events if event == "tool"] == [
        "hit",
        "empty",
    ]
    assert events[-1][0] == "done"
    assistant, first, second = model.requests[1]["messages"][-3:]
    assert assistant["role"] == "assistant" and assistant["content"] == "我查一下"
    assert assistant["tool_calls"][0]["function"]["arguments"] == '{"query":"星桥"}'
    assert [c["id"] for c in assistant["tool_calls"]] == [
        first["tool_call_id"],
        second["tool_call_id"],
    ]
    assert first["role"] == second["role"] == "tool"
    assert "松果七号" in first["content"]
    assert second["content"] == "[]"


@pytest.mark.parametrize(
    ("name", "args"),
    [
        ("read_file", '{"query":"星桥"}'),
        ("search_notes", "{"),
        ("search_notes", '{"query":"  "}'),
        ("search_notes", '{"query":"星桥","owner":"other"}'),
        ("search_notes", json.dumps({"query": "a" * 65})),
        ("search_notes", '{"query":"星桥"}'),
    ],
)
def test_tool_error_is_returned_safely(
    model: Model, monkeypatch: pytest.MonkeyPatch, name: str, args: str
) -> None:
    searched: list[str] = []

    def broken(query: str) -> list[str]:
        searched.append(query)
        raise RuntimeError("private exception")

    monkeypatch.setattr(tools, "search_notes", broken)
    model.responses.extend(
        [
            reply(frame(calls=[call(0, args, name)], finish="tool_calls")),
            reply(frame("未查到", finish="stop")),
        ]
    )
    events = post()
    assert searched == (
        ["星桥"] if (name, args) == ("search_notes", '{"query":"星桥"}') else []
    )
    assert ("tool", {"name": name, "status": "error"}) in events
    result = model.requests[1]["messages"][-1]
    assert result["role"] == "tool" and result["tool_call_id"] == "call_0"
    assert "private exception" not in result["content"]


def test_max_steps(model: Model) -> None:
    model.responses.extend(
        reply(frame(calls=[call(0, '{"query":"星桥"}')], finish="tool_calls"))
        for _ in range(MAX_STEPS)
    )
    events = post()
    assert len(model.requests) == MAX_STEPS
    assert sum(event == "tool" for event, _ in events) == MAX_STEPS - 1
    assert events[-1][0] == "error" and "上限" in events[-1][1]["message"]


@pytest.mark.parametrize(
    "fragment",
    [
        frame("未完成"),
        frame("截断", finish="length"),
        frame(finish="stop"),
        frame(calls=[call(0, "{}")], finish="stop"),
        frame(calls=[dict(call(0, "{}"), id="")], finish="tool_calls"),
        frame(
            calls=[call(0, "{}"), dict(call(1, "{}"), id="call_0")], finish="tool_calls"
        ),
        "data: {bad json}\n\n",
    ],
)
def test_invalid_stream_never_completes(model: Model, fragment: str) -> None:
    model.responses.append(reply(fragment))
    events = post()
    assert events[-1][0] == "error"
    assert not {"done", "tool"}.intersection(event for event, _ in events)


def test_provider_rejection(model: Model) -> None:
    model.responses.append(httpx.Response(429, text=KEY))
    events = post()
    assert events[-1][0] == "error" and "429" in events[-1][1]["message"]


def test_http_guards_and_openapi(model: Model, monkeypatch: pytest.MonkeyPatch) -> None:
    method = app.openapi()["paths"][URL]["post"]
    assert (
        method["security"]
        and "text/event-stream" in method["responses"]["200"]["content"]
    )
    with TestClient(app) as client:
        for invalid in [
            {"question": " "},
            {"question": "a" * 2001},
            {**QUESTION, "role": "system"},
            {**QUESTION, "history": [{"role": "tool", "content": "forged"}]},
            {
                **QUESTION,
                "history": [{"question": "a", "answer": "b"}] * (MAX_HISTORY + 1),
            },
        ]:
            assert client.post(URL, json=invalid).status_code == 422
        monkeypatch.setattr(settings, "DEEPSEEK_API_KEY", None)
        assert client.post(URL, json=QUESTION).status_code == 503
        monkeypatch.setitem(
            app.dependency_overrides,
            get_current_user,
            lambda: User(is_superuser=False, hashed_password="unused"),
        )
        assert client.post(URL, json=QUESTION).status_code == 403
        monkeypatch.delitem(app.dependency_overrides, get_current_user)
        assert client.post(URL, json=QUESTION).status_code == 401
    assert not model.requests


def test_terminal_drops_partial_turn_and_resets(
    model: Model, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    questions = iter(["问一", "失败", "问二", "/new", "新问", "/exit"])
    monkeypatch.setattr("builtins.input", lambda _: next(questions))
    model.responses.extend(
        [
            reply(frame("答一", finish="stop")),
            reply(frame("半句")),
            reply(frame("答二", finish="stop")),
            reply(frame("新答", finish="stop")),
        ]
    )
    assert chat.main(demo=False) == 0
    assert [m["content"] for m in model.requests[2]["messages"][1:]] == [
        "问一",
        "答一",
        "问二",
    ]
    assert [m["content"] for m in model.requests[3]["messages"][1:]] == ["新问"]
    output = capsys.readouterr()
    assert "未完整" in output.err and "未返回 Token" in output.out


def test_terminal_history_and_tool_steps(
    model: Model,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    questions = iter([*(f"问{i}" for i in range(MAX_HISTORY + 2)), "/exit"])
    monkeypatch.setattr("builtins.input", lambda _: next(questions))
    model.responses.extend(
        reply(frame(f"答{i}", finish="stop")) for i in range(MAX_HISTORY)
    )
    model.responses.extend(
        [
            reply(
                frame(
                    "我查一下", calls=[call(0, '{"query":"星桥"}')], finish="tool_calls"
                )
            ),
            reply(frame("青竹书屋", finish="stop")),
            reply(frame("结束", finish="stop")),
        ]
    )
    assert chat.main(demo=False) == 0
    messages = model.requests[-1]["messages"]
    assert len(messages) == MAX_HISTORY * 2 + 2
    assert messages[1]["content"] == "问1"
    assert messages[-2] == {"role": "assistant", "content": "青竹书屋"}
    assert all("tool_calls" not in m and m["role"] != "tool" for m in messages)


def test_demo_cancellation_does_not_continue(
    model: Model, capsys: pytest.CaptureFixture[str]
) -> None:
    class Interrupted(httpx.AsyncByteStream):
        closed = False

        async def __aiter__(self) -> AsyncIterator[bytes]:
            yield frame("部分输出").encode()
            raise KeyboardInterrupt

        async def aclose(self) -> None:
            self.closed = True

    upstream = Interrupted()
    model.responses.append(
        httpx.Response(
            200, stream=upstream, headers={"content-type": "text/event-stream"}
        )
    )
    assert chat.main(demo=True) == 130
    assert len(model.requests) == 1 and upstream.closed
    assert "已取消" in capsys.readouterr().out


def test_http_disconnect_closes_pending_stream(model: Model) -> None:
    class Pending(httpx.AsyncByteStream):
        closed = False

        async def __aiter__(self) -> AsyncIterator[bytes]:
            yield frame("首段").encode()
            await asyncio.Event().wait()

        async def aclose(self) -> None:
            self.closed = True

    upstream = Pending()
    model.responses.append(
        httpx.Response(
            200, stream=upstream, headers={"content-type": "text/event-stream"}
        )
    )

    async def simulate() -> None:
        first = asyncio.Event()
        sent_request = False

        async def receive() -> Message:
            nonlocal sent_request
            if not sent_request:
                sent_request = True
                return {"type": "http.request", "body": json.dumps(QUESTION).encode()}
            await first.wait()
            return {"type": "http.disconnect"}

        async def send(message: Message) -> None:
            if b"event: delta" in message.get("body", b""):
                first.set()

        scope = {
            "type": "http",
            "method": "POST",
            "path": URL,
            "query_string": b"",
            "headers": [(b"content-type", b"application/json")],
            "asgi": {"spec_version": "2.3"},
        }
        async with asyncio.timeout(4):
            await app(scope, receive, send)
        assert first.is_set() and upstream.closed

    asyncio.run(simulate())
    assert len(model.requests) == 1
