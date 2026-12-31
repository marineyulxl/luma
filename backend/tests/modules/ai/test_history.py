from importlib import import_module
from typing import Any
from uuid import uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi.testclient import TestClient
from sqlalchemy import inspect, text
from sqlmodel import Session

from app.core.config import settings
from app.core.security import get_password_hash
from app.main import app
from tests.database import temporary_schema_engine
from tests.helpers import random_lower_string
from tests.modules.accounts.factories import (
    create_random_user,
    user_authentication_headers,
)

URL = "/api/v1/ai/chat/threads"
QUESTION: dict[str, Any] = {
    "id": "q1",
    "parent_id": None,
    "expected_head": None,
    "body": {"role": "user", "text": "公开问题", "note_title": "练习材料"},
}
ANSWER: dict[str, Any] = {
    "id": "a1",
    "parent_id": "q1",
    "expected_head": "q1",
    "body": {
        "role": "assistant",
        "text": "**回答**\n🌱",
        "status": "complete",
        "tools": ["hit"],
        "usage": [{"input": 7, "output": 2, "total": 9}],
    },
}


def test_history_replay_and_regeneration(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    monkeypatch.setattr(settings, "DEEPSEEK_API_KEY", None)
    monkeypatch.setattr(settings, "OPENAI_API_KEY", None)
    headers = superuser_token_headers
    thread = f"{URL}/{uuid4()}"
    path = thread + "/messages"
    for endpoint in (URL, URL + "/{thread_id}", URL + "/{thread_id}/messages"):
        assert endpoint in app.openapi()["paths"]
    assert client.get(thread, headers=headers).status_code == 404
    assert client.post(path, headers=headers, json=ANSWER).status_code == 404
    for message in (QUESTION, ANSWER, QUESTION, ANSWER):
        res = client.post(path, headers=headers, json=message)
        assert res.status_code == 200
        assert res.headers["cache-control"] == "no-store"
        assert res.json()["title"] == "公开问题"
    assert client.get(URL, headers=headers).json()[0] == res.json()
    response = client.get(thread, headers=headers)
    assert response.headers["cache-control"] == "no-store"
    assert response.json()["head_id"] == "a1"
    rows = response.json()["messages"]
    assert len(rows) == 2
    assert rows[1]["body"] == ANSWER["body"]
    assert rows[0]["body"] == QUESTION["body"]
    for invalid in (
        {**ANSWER, "body": {**ANSWER["body"], "text": "覆盖"}},
        {**ANSWER, "id": "stale"},
        {**ANSWER, "expected_head": "a1", "id": "wrong", "parent_id": "unknown"},
        {**QUESTION, "id": "other"},
    ):
        assert client.post(path, headers=headers, json=invalid).status_code == 409
    retry = {**ANSWER, "expected_head": "a1", "id": "a2"}
    assert client.post(path, headers=headers, json=retry).status_code == 200
    assert client.post(path, headers=headers, json=ANSWER).status_code == 200
    result = client.get(thread, headers=headers).json()
    assert result["head_id"] == "a2"
    assert [row["parent_id"] for row in result["messages"]] == [None, "q1", "q1"]


def test_history_is_private(
    client: TestClient,
    db: Session,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
) -> None:
    thread = f"{URL}/{uuid4()}"
    path = thread + "/messages"
    assert client.get(URL).status_code == 401
    assert client.get(URL, headers=normal_user_token_headers).status_code == 403
    assert (
        client.post(path, headers=normal_user_token_headers, json=QUESTION).status_code
        == 403
    )
    for data in (
        {"owner_id": str(uuid4())},
        {"body": {**QUESTION["body"], "note_text": "拒绝"}},
        {"body": {"role": "system", "text": "拒绝"}},
    ):
        assert (
            client.post(
                path, headers=superuser_token_headers, json={**QUESTION, **data}
            ).status_code
            == 422
        )
    assert (
        client.post(path, headers=superuser_token_headers, json=QUESTION).status_code
        == 200
    )
    other = create_random_user(db)
    password = random_lower_string()
    other.is_superuser = True
    other.hashed_password = get_password_hash(password)
    db.add(other)
    db.commit()
    assert other.email
    headers = user_authentication_headers(
        client=client, email=other.email, password=password
    )
    assert client.get(URL, headers=headers).json() == []
    assert client.get(thread, headers=headers).status_code == 404
    for data in (QUESTION, ANSWER):
        assert client.post(path, headers=headers, json=data).status_code == 404
    assert (
        len(client.get(thread, headers=superuser_token_headers).json()["messages"]) == 1
    )


def test_history_migration() -> None:
    migration = import_module("app.alembic.versions.c3d710ba2f86_ai_history")
    with temporary_schema_engine() as engine, engine.begin() as conn:
        assert conn.scalar(text("SELECT current_schema()")).startswith("luma_test_")
        with Operations.context(MigrationContext.configure(conn)):
            migration.downgrade()
            assert not inspect(conn).has_table("ai_threads")
            migration.upgrade()
            assert inspect(conn).has_table("ai_messages")
            assert inspect(conn).has_table("ai_threads")
            assert inspect(conn).has_table("conversations")
