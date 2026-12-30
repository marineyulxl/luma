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


def messages(*texts: str) -> list[dict[str, Any]]:
    return [
        {
            "role": "assistant" if i % 2 else "user",
            "content": [{"type": "text", "text": text}],
        }
        for i, text in enumerate(texts)
    ]


QUESTION = {"messages": messages("搜索样例笔记")}
KEY = "fake-key-for-tests"
OPENAI_KEY = "fake-other-provider-key"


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
        self.openai = False
        self.requests: list[dict[str, Any]] = []
        self.responses: list[httpx.Response] = []


@pytest.fixture
def model(monkeypatch: pytest.MonkeyPatch) -> Model:
    model = Model()
    monkeypatch.setattr(settings, "AI_PROVIDER", "deepseek")
    monkeypatch.setattr(settings, "DEEPSEEK_MODEL", "deepseek-flash")
    monkeypatch.setattr(settings, "DEEPSEEK_API_KEY", SecretStr(KEY))
    monkeypatch.setattr(settings, "OPENAI_MODEL", "test-model")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", SecretStr(OPENAI_KEY))
    monkeypatch.setenv("OPENAI_ORG_ID", "test-org")
    monkeypatch.setenv("OPENAI_PROJECT_ID", "test-project")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://example.invalid")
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
        body = json.loads(request.content)
        if model.openai:
            assert request.url == "https://api.openai.com/v1/chat/completions"
            assert request.headers["authorization"] == f"Bearer {OPENAI_KEY}"
            assert body["model"] == "test-model"
            assert body["max_completion_tokens"] == 1024
            assert "thinking" not in body and "max_tokens" not in body
        else:
            assert request.url == "https://api.deepseek.com/chat/completions"
            assert request.headers["authorization"] == f"Bearer {KEY}"
            assert "openai-organization" not in request.headers
            assert "openai-project" not in request.headers
            assert body["max_tokens"] == 1024 and "max_completion_tokens" not in body
            assert body["thinking"] == {"type": "disabled"}
        model.requests.append(body)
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
    assert KEY not in res.text and OPENAI_KEY not in res.text
    assert res.headers["x-vercel-ai-ui-message-stream"] == "v1"
    frames = [
        line.removeprefix("data: ")
        for line in res.text.splitlines()
        if line.startswith("data: ")
    ]
    assert frames.pop() == "[DONE]"
    events = []
    for frame_text in frames:
        event = json.loads(frame_text)
        events.append((event.pop("type"), event))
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
    assert post(
        {
            "messages": messages(*"甲乙丙丁戊"),
            "runConfig": {},
            "tools": [],
            "threadId": "test",
            "parentId": "a",
            "unstable_assistantMessageId": "b",
        }
    ) == [
        ("start-step", {}),
        ("text-start", {"id": "1"}),
        ("text-delta", {"id": "1", "delta": "你"}),
        ("text-delta", {"id": "1", "delta": "好\n"}),
        ("data-usage", {"data": {"input": 7, "output": 2, "total": 9}}),
        ("text-end", {"id": "1"}),
        ("finish-step", {}),
        ("finish", {"finishReason": "stop"}),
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


@pytest.mark.parametrize("provider", ["deepseek", "openai"])
def test_interleaved_calls_and_matching_results(
    model: Model, monkeypatch: pytest.MonkeyPatch, provider: str
) -> None:
    model.openai = provider == "openai"
    monkeypatch.setattr(settings, "AI_PROVIDER", provider)
    monkeypatch.setattr(settings, "DEEPSEEK_MODEL", "test-deepseek")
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
    for body in model.requests:
        assert body["model"] == ("test-model" if model.openai else "test-deepseek")
        assert body["stream"] and body["stream_options"]["include_usage"]
        assert body["tools"][0]["function"]["name"] == "search_notes"
    assert [
        data["data"]["status"] for event, data in events if event == "data-tool"
    ] == [
        "hit",
        "empty",
    ]
    assert events[-1][0] == "finish"
    assert ("reset-step", {}) in events
    assert ("text-delta", {"id": "2", "delta": "青竹书屋"}) in events
    assert (
        "data-usage",
        {"data": {"input": None, "output": None, "total": None}},
    ) in events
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
    assert ("data-tool", {"data": {"name": name, "status": "error"}}) in events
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
    assert sum(event == "data-tool" for event, _ in events) == MAX_STEPS - 1
    assert events[-1][0] == "error" and "上限" in events[-1][1]["errorText"]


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
    assert not {"finish", "data-tool"}.intersection(event for event, _ in events)


def test_provider_rejection(model: Model) -> None:
    model.responses.append(httpx.Response(429, text=KEY))
    events = post()
    assert events[-1][0] == "error" and "429" in events[-1][1]["errorText"]


def test_openai_failure_does_not_fall_back(
    model: Model, monkeypatch: pytest.MonkeyPatch
) -> None:
    model.openai = True
    monkeypatch.setattr(settings, "AI_PROVIDER", "openai")
    model.responses.append(httpx.Response(401, text=OPENAI_KEY))
    events = post()
    assert events[-1][0] == "error"
    assert "OPENAI_API_KEY" in events[-1][1]["errorText"]
    assert len(model.requests) == 1


@pytest.mark.parametrize(
    ("provider", "variable", "value"),
    [
        ("invalid", "AI_PROVIDER", "invalid"),
        ("openai", "OPENAI_MODEL", ""),
        ("openai", "OPENAI_API_KEY", None),
        ("openai", "OPENAI_API_KEY", SecretStr("bad key")),
        ("deepseek", "DEEPSEEK_MODEL", "bad\nmodel"),
        ("deepseek", "DEEPSEEK_API_KEY", None),
    ],
)
def test_invalid_config_stops_before_stream(
    model: Model,
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    provider: str,
    variable: str,
    value: str | SecretStr | None,
) -> None:
    monkeypatch.setattr(settings, "AI_PROVIDER", provider)
    monkeypatch.setattr(settings, variable, value)
    assert chat.main(demo=True) == 1
    assert variable in capsys.readouterr().err
    with TestClient(app) as client:
        response = client.post(URL, json=QUESTION)
    assert response.status_code == 503
    assert response.json()["code"] == "ai_unavailable"
    assert variable in response.json()["message"]
    assert not model.requests


def test_openai_terminal_demo(
    model: Model, monkeypatch: pytest.MonkeyPatch, capsys: pytest.CaptureFixture[str]
) -> None:
    monkeypatch.setattr(settings, "AI_PROVIDER", "openai")
    model.openai = True
    model.responses.extend(
        [
            reply(frame("星桥读书会", finish="stop")),
            reply(frame(calls=[call(0, '{"query":"星桥"}')], finish="tool_calls")),
            reply(frame("青竹书屋", finish="stop")),
        ]
    )
    assert chat.main(demo=True) == 0
    assert model.requests[1]["messages"][-2]["content"] == "星桥读书会"
    assert "松果七号" in model.requests[2]["messages"][-1]["content"]
    output = capsys.readouterr().out
    assert "OpenAI（test-model）" in output and "search_notes" in output
    assert OPENAI_KEY not in output and KEY not in output


def test_http_guards_and_openapi(model: Model, monkeypatch: pytest.MonkeyPatch) -> None:
    method = app.openapi()["paths"][URL]["post"]
    assert (
        method["security"]
        and "text/event-stream" in method["responses"]["200"]["content"]
    )
    with TestClient(app) as client:
        for invalid in [
            {**QUESTION, "provider": "openai"},
            {**QUESTION, "model": "other"},
            {**QUESTION, "api_key": "other"},
            {**QUESTION, "base_url": "https://example.invalid"},
            {"messages": messages(" ")},
            {"messages": messages("a" * 2001)},
            {"messages": messages("a", "b" * 8193, "c")},
            {"messages": messages("a", "b")},
            {"messages": messages("a", "b", "c")[:1] * 3},
            {"messages": [{**messages("a")[0], "role": "system"}]},
            {
                "messages": [
                    {"role": "user", "content": [{"type": "file", "text": "x"}]}
                ]
            },
            {"messages": messages(*("ab" * (MAX_HISTORY + 1) + "c"))},
            {**QUESTION, "tools": [{"name": "read_file"}]},
            {**QUESTION, "system": "untrusted"},
            {**QUESTION, "runConfig": {"model": "fake"}},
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
            if b"text-delta" in message.get("body", b""):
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
