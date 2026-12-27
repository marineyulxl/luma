from typing import Any, cast
from uuid import uuid4

from fastapi.testclient import TestClient
from httpx import Response
from sqlmodel import Session, select

from app.modules.ingestion.models import Conversation, ConversationMessage

URL = "/api/v1/imports/extension"
NOTES = "/api/v1/contents"


def sample(client: TestClient, headers: dict[str, str]) -> dict[str, object]:
    return {
        "account_id": client.get("/api/v1/users/me", headers=headers).json()["id"],
        "platform": "doubao",
        "conversation_id": uuid4().hex,
        "page_id": str(uuid4()),
        "request_id": str(uuid4()),
        "title": "问答",
        "tags": ["学习", "学习"],
        "memo": uuid4().hex,
        "messages": [
            {"message_id": "q", "role": "user", "text": "一\n二"},
            {
                "message_id": "a",
                "role": "assistant",
                "text": "<script>三</script>",
                "gap": True,
            },
        ],
    }


def test_clip(
    client: TestClient,
    db: Session,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
) -> None:
    headers = superuser_token_headers
    data = sample(client, headers)

    def send(**changes: object) -> dict[str, Any]:
        response = client.post(URL, json={**data, **changes}, headers=headers)
        assert response.status_code == 200, response.text
        return cast(dict[str, Any], response.json())

    assert client.post(URL, json=data).status_code == 401
    assert (
        client.post(URL, json=data, headers=normal_user_token_headers).status_code
        == 403
    )
    saved = send()
    assert saved["added"] == 2 and saved == send()
    note = NOTES + "/" + saved["content_id"]
    assert client.get(note, headers=normal_user_token_headers).status_code == 404
    assert (
        client.post(URL, json={**data, "memo": "changed"}, headers=headers).status_code
        == 409
    )
    assert send(request_id=str(uuid4()))["status"] == "duplicate"
    detail = client.get(note, headers=headers).json()
    assert len(detail["tag_ids"]) == 1
    assert "中间有未收藏" in str(detail["body"])
    assert (
        client.get(NOTES, params={"q": str(data["memo"])}, headers=headers).json()[
            "items"
        ][0]["id"]
        == saved["content_id"]
    )
    assert (
        client.post(
            URL,
            json={
                **data,
                "request_id": str(uuid4()),
                "messages": [{"message_id": "q", "role": "user", "text": "changed"}],
            },
            headers=headers,
        ).status_code
        == 409
    )
    extra = {
        "request_id": str(uuid4()),
        "messages": [
            {"message_id": "q", "role": "user", "text": "一\n二"},
            {"message_id": "new", "role": "assistant", "text": "新回复"},
        ],
        "memo": "",
    }
    partial = send(**extra)
    assert partial["status"] == "partial" and partial["pending"] == [1]
    added = send(**extra, append_to=saved["content_id"], expected_version=1)
    assert added["version"] == 2 and added["added"] == 1
    assert added == send(**extra, append_to=saved["content_id"], expected_version=1)
    memo = send(
        request_id=str(uuid4()),
        append_to=saved["content_id"],
        expected_version=2,
        memo="补记二",
    )
    assert memo["added"] == 0 and memo["version"] == 3
    body = str(client.get(note, headers=headers).json()["body"])
    assert "补记二" in body and str(data["memo"]) in body and "新回复" in body
    rows = db.exec(
        select(ConversationMessage)
        .join(Conversation)
        .where(Conversation.external_id == data["conversation_id"])
    ).all()
    assert len(rows) == 3 and "补记二" not in str(rows)
    db.rollback()


def test_fallback_and_rollback(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    headers = superuser_token_headers
    data = {
        **sample(client, headers),
        "conversation_id": None,
        "messages": [{"role": "unknown", "text": "片段"}],
    }

    def send(**changes: object) -> Response:
        return cast(
            Response, client.post(URL, json={**data, **changes}, headers=headers)
        )

    assert send(conversation_id="a?token=private").status_code == 422
    assert send(messages=[]).status_code == 422
    assert send(folder_id=str(uuid4())).status_code == 404
    assert send().json()["status"] == "saved"
    assert send(request_id=str(uuid4())).json()["status"] == "duplicate"
    assert (
        send(request_id=str(uuid4()), page_id=str(uuid4())).json()["status"] == "saved"
    )
