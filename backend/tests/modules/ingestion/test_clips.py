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
    assert detail["has_conversation"]
    reader = "/api/v1/conversations/by-note/" + saved["content_id"]
    search = "/api/v1/conversations/messages"
    assert client.get(reader, headers=normal_user_token_headers).status_code == 404
    assert client.get(reader).status_code == 401
    turns = client.get(reader, headers=headers).json()[0]["messages"]
    assert [m["role"] for m in turns] == ["user", "assistant"]
    assert turns[1]["gap"] and turns[1]["text"] == "<script>三</script>"
    params = {"q": "三", "tag_id": detail["tag_ids"][0]}
    hits = client.get(search, params=params, headers=headers).json()
    assert hits[0]["message_id"] == turns[1]["id"]
    assert hits[0]["note_id"] == saved["content_id"]
    for query, auth in [
        ({"q": "三"}, normal_user_token_headers),
        ({"q": "三", "tag_id": str(uuid4())}, headers),
        ({"q": "%_"}, headers),
        ({**params, "offset": 10}, headers),
    ]:
        assert client.get(search, params=query, headers=auth).json() == []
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
    fragments = client.get(reader, headers=headers).json()
    assert [len(f["messages"]) for f in fragments] == [2, 1]
    assert fragments[1]["messages"][0]["text"] == "新回复"
    assert (
        client.delete(note, params={"expected_version": 3}, headers=headers).status_code
        == 204
    )
    assert client.get(reader, headers=headers).status_code == 404
    assert client.get(search, params={"q": "新回复"}, headers=headers).json() == []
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


def test_clip_layout(
    client: TestClient, superuser_token_headers: dict[str, str]
) -> None:
    headers = superuser_token_headers
    data = sample(client, headers)
    message = {"role": "assistant", "text": "学习🚀计划"}
    for invalid in [
        [[0, 7, "h2", 0, ""]],
        [[0, 4, "script", 0, ""]],
        [[0, 4, "bar", 300, "url(x)"]],
        [[0, 4, "p", 0, ""], [2, 6, "strong", 0, ""]],
    ]:
        data["messages"] = [{**message, "layout": invalid}]
        assert client.post(URL, json=data, headers=headers).status_code == 422
    layout = [[0, 6, "card", 0, ""], [0, 4, "h2", 0, ""], [4, 6, "strong", 0, ""]]
    data["messages"] = [{**message, "layout": layout}]
    saved = client.post(URL, json=data, headers=headers).json()
    note = saved["content_id"]
    detail = client.get(NOTES + "/" + note, headers=headers).json()
    block = next(
        b for b in detail["body"]["content"] if b["type"] == "conversationLayout"
    )
    assert block["attrs"]["layout"] == layout
    assert block["content"][0]["text"] == message["text"]
    original = client.get(
        "/api/v1/conversations/by-note/" + note, headers=headers
    ).json()
    assert original[0]["messages"][0]["layout"] == layout
    assert (
        client.post(
            URL, json={**data, "request_id": str(uuid4())}, headers=headers
        ).json()["status"]
        == "duplicate"
    )


def test_html_sources(
    client: TestClient,
    superuser_token_headers: dict[str, str],
    normal_user_token_headers: dict[str, str],
) -> None:
    h = superuser_token_headers
    url = "/api/v1/imports/html"
    html = '<h2 style="color:#282828">首日计划</h2>'
    doc = {
        "content": [
            {
                "type": "heading",
                "attrs": {"level": 2},
                "content": [{"type": "text", "text": "首日计划"}],
            }
        ]
    }
    data = {
        "batch_id": str(uuid4()),
        "title": "样例",
        "path": "课程/示例.html",
        "source": html,
        "body": doc,
    }
    for unsafe in [
        "<script>alert(1)</script>",
        '<p onclick="x">test</p>',
        '<p style="color:url(x)">test</p>',
        "<iframe></iframe>",
    ]:
        assert (
            client.post(url, headers=h, json={**data, "source": unsafe}).status_code
            == 422
        )
    note = client.post(url, headers=h, json=data).json()["content_id"]
    assert client.post(url, headers=h, json=data).json()["skipped"]
    assert client.get(NOTES + "/" + note, headers=h).json()["html_snapshot"] == html
    assert (
        client.get(NOTES + "/" + note, headers=normal_user_token_headers).status_code
        == 404
    )
    clip = sample(client, h)
    clip["messages"] = [
        {"role": "assistant", "text": "首日计划", "html": html, "editable": doc}
    ]
    saved = client.post(URL, headers=h, json=clip).json()["content_id"]
    blocks = client.get(NOTES + "/" + saved, headers=h).json()["body"]["content"]
    assert any(
        block["type"] == "heading" and block["content"][0]["text"] == "首日计划"
        for block in blocks
    )
    assert (
        client.get("/api/v1/conversations/by-note/" + saved, headers=h).json()[0][
            "messages"
        ][0]["html"]
        == html
    )
