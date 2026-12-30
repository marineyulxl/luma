import json

import httpx
import pytest
from pydantic import SecretStr

from app.core.config import settings
from scripts import check_deepseek, check_model

KEY = "test-only-deepseek-key"


@pytest.fixture
def requests(monkeypatch: pytest.MonkeyPatch) -> list[httpx.Request]:
    sent: list[httpx.Request] = []
    monkeypatch.setattr(settings, "DEEPSEEK_MODEL", "deepseek-flash")
    monkeypatch.setattr(settings, "DEEPSEEK_API_KEY", SecretStr(KEY))
    monkeypatch.setenv("OPENAI_API_KEY", "unrelated-key")
    monkeypatch.setenv("OPENAI_BASE_URL", "https://example.invalid")
    monkeypatch.setenv("OPENAI_ORG_ID", "test-org")
    monkeypatch.setenv("OPENAI_PROJECT_ID", "test-project")
    monkeypatch.delenv("OPENAI_CUSTOM_HEADERS", raising=False)

    def send(
        _client: httpx.Client, request: httpx.Request, **_kwargs: object
    ) -> httpx.Response:
        sent.append(request)
        return httpx.Response(
            200,
            request=request,
            json={
                "id": "test",
                "object": "chat.completion",
                "model": "deepseek-flash",
                "created": 1,
                "choices": [
                    {
                        "index": 0,
                        "finish_reason": "stop",
                        "message": {"role": "assistant", "content": "文本单元。"},
                    }
                ],
                "usage": {
                    "prompt_tokens": 14,
                    "completion_tokens": 5,
                    "total_tokens": 19,
                },
            },
        )

    monkeypatch.setattr(httpx.Client, "send", send)
    return sent


def test_single_turn(
    requests: list[httpx.Request], capsys: pytest.CaptureFixture[str]
) -> None:
    assert check_deepseek.main() == 0
    (request,) = requests
    assert request.method == "POST"
    assert str(request.url) == "https://api.deepseek.com/chat/completions"
    assert request.headers["authorization"] == f"Bearer {KEY}"
    assert "openai-organization" not in request.headers
    assert "openai-project" not in request.headers
    body = json.loads(request.content)
    assert body["model"] == "deepseek-flash"
    assert body["messages"] == [{"role": "user", "content": check_deepseek.QUESTION}]
    assert body["stream"] is False
    assert body["thinking"]["type"] == "disabled"
    assert body["max_tokens"] == 128
    output = capsys.readouterr()
    assert "文本单元。" in output.out
    assert "输入 14，输出 5，合计 19" in output.out
    assert KEY not in output.out + output.err


def test_configured_model_and_legacy_command(
    requests: list[httpx.Request],
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
) -> None:
    monkeypatch.setattr(settings, "AI_PROVIDER", "openai")
    monkeypatch.setattr(settings, "OPENAI_API_KEY", SecretStr("openai-test-key"))
    monkeypatch.setattr(settings, "OPENAI_MODEL", "test-model")
    monkeypatch.setattr(settings, "DEEPSEEK_MODEL", "another-deepseek")
    assert check_model.main() == 0
    assert check_deepseek.main() == 0
    first, second = requests
    assert first.url == "https://api.openai.com/v1/chat/completions"
    assert first.headers["authorization"] == "Bearer openai-test-key"
    body = json.loads(first.content)
    assert body["model"] == "test-model" and body["max_completion_tokens"] == 128
    assert "thinking" not in body and "max_tokens" not in body
    assert second.url == "https://api.deepseek.com/chat/completions"
    assert second.headers["authorization"] == f"Bearer {KEY}"
    assert json.loads(second.content)["model"] == "another-deepseek"
    output = capsys.readouterr().out
    assert "OpenAI · test-model" in output and "DeepSeek · another-deepseek" in output
    assert "openai-test-key" not in output and KEY not in output


@pytest.mark.parametrize("key", [None, SecretStr("  "), SecretStr("无效密钥")])
def test_no_usable_key(
    requests: list[httpx.Request],
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    key: SecretStr | None,
) -> None:
    monkeypatch.setattr(settings, "DEEPSEEK_API_KEY", key)
    assert check_deepseek.main() == 1
    assert "DEEPSEEK_API_KEY" in capsys.readouterr().err
    assert not requests


def test_no_foreign_headers(
    requests: list[httpx.Request], monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("OPENAI_CUSTOM_HEADERS", "X-Secret: private")
    assert check_deepseek.main() == 1
    assert not requests


@pytest.mark.parametrize(
    ("status", "message"),
    [
        (401, "认证失败"),
        (402, "余额不足"),
        (429, "请求过于频繁"),
        (503, "服务繁忙"),
        (500, "请求失败"),
        (0, "请求超时"),
        (-1, "无法连接"),
    ],
)
def test_errors_are_redacted(
    requests: list[httpx.Request],
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    status: int,
    message: str,
) -> None:
    def fail(
        _client: httpx.Client, request: httpx.Request, **_kwargs: object
    ) -> httpx.Response:
        requests.append(request)
        if status == 0:
            raise httpx.ReadTimeout(KEY, request=request)
        if status == -1:
            raise httpx.ConnectError(KEY, request=request)
        return httpx.Response(status, request=request, json={"error": {"message": KEY}})

    monkeypatch.setattr(httpx.Client, "send", fail)
    assert check_deepseek.main() == 1
    assert len(requests) == 1
    output = capsys.readouterr()
    assert message in output.err
    assert KEY not in output.err + output.out


@pytest.mark.parametrize(
    ("choices", "code", "message"),
    [
        ([], 1, "未返回有效回答"),
        (
            [{"finish_reason": "length", "message": {"content": "截断"}}],
            1,
            "未完整生成",
        ),
        ([{"finish_reason": "stop", "message": {"content": " "}}], 1, "回答为空"),
        (
            [{"finish_reason": "stop", "message": {"content": "回答"}}],
            0,
            "未返回 Token 用量",
        ),
    ],
)
def test_incomplete_response(
    requests: list[httpx.Request],
    monkeypatch: pytest.MonkeyPatch,
    capsys: pytest.CaptureFixture[str],
    choices: list[object],
    code: int,
    message: str,
) -> None:
    def respond(
        _client: httpx.Client, request: httpx.Request, **_kwargs: object
    ) -> httpx.Response:
        requests.append(request)
        return httpx.Response(200, request=request, json={"choices": choices})

    monkeypatch.setattr(httpx.Client, "send", respond)
    assert check_deepseek.main() == code
    assert len(requests) == 1
    output = capsys.readouterr()
    assert message in output.err + output.out
