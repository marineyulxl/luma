import json
from typing import Any
from uuid import uuid4

import httpx
import pytest
from fastapi.testclient import TestClient
from pydantic import SecretStr

from app.core.config import settings
from app.main import app
from app.modules.ai.schemas import MAX_NOTE
from tests.modules.ai.test_chat import URL, call, frame, messages, reply


def test_confirmed_note_only(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    headers = superuser_token_headers
    monkeypatch.setattr(settings, "AI_PROVIDER", "deepseek")
    monkeypatch.setattr(settings, "DEEPSEEK_MODEL", "test-model")
    monkeypatch.setattr(settings, "DEEPSEEK_API_KEY", SecretStr("fake"))
    monkeypatch.delenv("OPENAI_CUSTOM_HEADERS", raising=False)
    sent: list[dict[str, Any]] = []

    async def send(
        _client: httpx.AsyncClient, request: httpx.Request, **_kwargs: object
    ) -> httpx.Response:
        sent.append(json.loads(request.content))
        if len(sent) == 1:
            response = reply(
                frame(calls=[call(0, '{"query":"星桥"}')], finish="tool_calls")
            )
        else:
            response = reply(frame("已完成", finish="stop"))
        response.request = request
        return response

    monkeypatch.setattr(httpx.AsyncClient, "send", send)
    text = "星桥原文\n" + "🌱" * MAX_NOTE + "不应外发"
    body = {
        "type": "doc",
        "content": [{"type": "paragraph", "content": [{"type": "text", "text": text}]}],
    }

    def create(auth: dict[str, str]) -> str:
        result = client.post(
            "/api/v1/contents",
            headers=auth,
            json={
                "request_id": str(uuid4()),
                "title": "不应外发的标题",
                "body": body,
            },
        )
        assert result.status_code == 201
        return str(result.json()["id"])

    private = create(normal_user_token_headers)
    note_id = create(headers)
    path = f"/api/v1/ai/chat/notes/{note_id}/preview"
    assert path.replace(note_id, "{note_id}") in app.openapi()["paths"]
    assert client.get(path).status_code == 401
    assert client.get(path, headers=normal_user_token_headers).status_code == 403
    assert (
        client.get(path.replace(note_id, private), headers=headers).status_code == 404
    )
    result = client.get(path, headers=headers)
    assert result.headers["cache-control"] == "no-store"
    view = result.json()
    assert view["text"] == text[:MAX_NOTE] and view["truncated"]
    note = {k: view[k] for k in ("note_id", "version", "model", "provider")}
    data = {"messages": messages("查找星桥"), "note": {**note, "confirmed": True}}

    def post(**changes: object) -> int:
        return int(
            client.post(URL, headers=headers, json={**data, **changes}).status_code
        )

    assert post(note=note) == 422
    assert post(note={**note, "confirmed": False}) == 422
    assert post(note={**note, "confirmed": True, "text": "替换内容"}) == 422
    assert post(note={**note, "confirmed": True, "note_id": private}) == 404
    assert post(note={**note, "confirmed": True, "provider": "OpenAI"}) == 409
    assert post(note={**note, "confirmed": True, "model": "other"}) == 409
    assert post(messages=messages("历史", "回答", "提问")) == 422
    assert not sent
    assert post() == 200
    assert len(sent) == 2
    assert "不应外发" not in json.dumps(sent, ensure_ascii=False)
    assert note_id not in json.dumps(sent)
    assert json.loads(sent[0]["messages"][-1]["content"]) == {
        "question": "查找星桥",
        "note": view["text"],
    }
    assert json.loads(sent[1]["messages"][-1]["content"]) == ["星桥原文"]
    url = f"/api/v1/contents/{note_id}"
    assert (
        client.patch(
            url,
            headers=headers,
            json={"title": "新版本", "body": body, "expected_version": 1},
        ).status_code
        == 200
    )
    assert post() == 409
    assert (
        client.delete(url, headers=headers, params={"expected_version": 2}).status_code
        == 204
    )
    assert post() == 404
    assert len(sent) == 2
