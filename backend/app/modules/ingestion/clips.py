"""只接收经用户确认的文字，原始消息与可编辑笔记在同一事务内写入。"""

import json
from hashlib import sha256
from uuid import UUID, uuid4

from sqlmodel import Session, col, select

from app.api.schemas import ApiError
from app.core.time import get_datetime_utc
from app.modules.content import service
from app.modules.content.models import Content, ContentSource
from app.modules.content.schemas import ContentCreate, Document, EditorNode, NoteSave
from app.modules.ingestion.models import (
    Conversation,
    ConversationMessage,
    ImportItem,
    ImportJob,
    Source,
    SourceVersion,
)
from app.modules.ingestion.schemas import ClipMessage, ClipResult, ConversationClip
from app.modules.organization.models import Tag
from app.modules.organization.service import lock_owner, name_key

PLATFORMS = {
    "doubao": ("豆包", "https://www.doubao.com/chat/"),
    "chatgpt": ("ChatGPT", "https://chatgpt.com/c/"),
}
ROLES = {"user": "我", "assistant": "AI", "unknown": "未知"}


def digest(data: object) -> str:
    return sha256(json.dumps(data, sort_keys=True).encode()).hexdigest()


def tag_ids(db: Session, owner: UUID, names: list[str]) -> list[UUID]:
    keys = {name_key(n): n.strip() for n in names}
    if not keys:
        return []
    known = {
        t.name_key: t.id
        for t in db.exec(
            select(Tag).where(Tag.owner_id == owner, col(Tag.name_key).in_(keys))
        )
    }
    now = get_datetime_utc()
    for key, name in keys.items():
        if key not in known:
            tag = Tag(
                owner_id=owner, name=name, name_key=key, created_at=now, updated_at=now
            )
            db.add(tag)
            known[key] = tag.id
    db.flush()
    return list(known.values())


def paragraph(text: str, *, bold: bool = False) -> EditorNode:
    parts: list[EditorNode] = []
    for index, line in enumerate(text.split("\n")):
        if index:
            parts.append(EditorNode(type="hardBreak"))
        if line:
            parts.append(
                EditorNode(
                    type="text", text=line, marks=[{"type": "bold"}] if bold else []
                )
            )
    return EditorNode(type="paragraph", content=parts)


def render(
    clip: ConversationClip, messages: list[ClipMessage], url: str | None
) -> list[EditorNode]:
    nodes: list[EditorNode] = []
    if messages:
        nodes.append(paragraph(f"{PLATFORMS[clip.platform][0]} · 对话片段", bold=True))
        if url:
            nodes.append(paragraph(url))
    for msg in messages:
        if msg.gap:
            nodes.append(paragraph("⋯ 中间有未收藏的消息 ⋯"))
        label = ROLES[msg.role]
        if msg.occurred_at:
            label += " · " + msg.occurred_at.isoformat()
        nodes.append(paragraph(label, bold=True))
        if msg.html and msg.editable:
            nodes.extend(msg.editable.content)
        elif msg.layout:
            nodes.append(
                EditorNode(
                    type="conversationLayout",
                    attrs={"layout": json.loads(json.dumps(msg.layout))},
                    content=[EditorNode(type="text", text=msg.text)],
                )
            )
        else:
            nodes.append(paragraph(msg.text))
        if msg.missing_media:
            nodes.append(paragraph("〔图片或附件未收藏〕"))
    if clip.memo.strip():
        nodes.extend([paragraph("下次想接着问什么？", bold=True), paragraph(clip.memo)])
    return nodes


def previous_messages(
    db: Session, owner: UUID, clip: ConversationClip, key: str, checksum: str
) -> tuple[UUID | None, list[int]]:
    # 没有稳定消息 ID 时仅对同一来源的整批有序内容去重。
    prior = db.exec(
        select(ImportItem.content_id).where(
            ImportItem.owner_id == owner,
            ImportItem.item_key == key,
            ImportItem.source_hash == checksum,
            col(ImportItem.content_id).is_not(None),
        )
    ).first()
    if prior:
        return prior, []
    ids = [m.message_id for m in clip.messages if m.message_id]
    if not ids or not clip.conversation_id:
        return None, list(range(len(clip.messages)))
    rows = db.exec(
        select(ImportItem.content_id, ConversationMessage)
        .select_from(ConversationMessage)
        .join(Conversation, col(Conversation.id) == ConversationMessage.conversation_id)
        .join(ImportItem, col(ImportItem.id) == Conversation.import_item_id)
        .where(
            Conversation.owner_id == owner,
            Conversation.platform == clip.platform,
            Conversation.external_id == clip.conversation_id,
            ConversationMessage.owner_id == owner,
            col(ConversationMessage.external_message_id).in_(ids),
            ImportItem.owner_id == owner,
            col(ImportItem.content_id).is_not(None),
        )
    ).all()
    saved = {m.external_message_id: m for _, m in rows}
    targets = {target for target, _ in rows}
    if len(targets) > 1:
        raise ApiError(409, "multiple_clips", "消息已分属多条收藏，请分别选择")
    pending = []
    for i, m in enumerate(clip.messages):
        old = saved.get(m.message_id)
        if old is None:
            pending.append(i)
        elif old.role != m.role or old.body != original(m):
            raise ApiError(409, "message_changed", "原消息已变化，未覆盖旧收藏")
    return next(iter(targets), None), pending


def original(message: ClipMessage) -> dict[str, object]:
    result: dict[str, object] = {
        "text": message.text,
        "missing_media": message.missing_media,
    }
    if message.html:
        result["html"] = message.html
    if message.layout:
        result["layout"] = [list(span) for span in message.layout]
    return result


def save(db: Session, owner: UUID, clip: ConversationClip) -> ClipResult:
    if clip.account_id != owner:
        raise ApiError(403, "account_changed", "账号已变更，请重新连接")
    lock_owner(db, owner)
    request = f"clip:{clip.request_id}"
    payload = clip.model_dump(mode="json")
    for row in payload["messages"]:
        for field in ("html", "editable", "layout"):
            if row[field] is None:
                del row[field]
    fingerprint = digest(payload)
    replay = db.exec(
        select(ImportItem)
        .join(ImportJob, col(ImportJob.id) == ImportItem.job_id)
        .where(ImportJob.owner_id == owner, ImportJob.idempotency_key == request)
    ).first()
    if replay:
        if replay.error_detail is not None or not replay.content_id:
            raise ApiError(409, "clip_unavailable", "原收藏不可用")
        version = db.get(SourceVersion, replay.source_version_id)
        assert version and isinstance(version.metadata_json, dict)
        meta = version.metadata_json
        if meta["request_hash"] != fingerprint:
            raise ApiError(409, "request_conflict", "请求编号已被使用")
        return ClipResult(
            content_id=replay.content_id,
            status="saved",
            version=meta["version"],
            added=meta["added"],
        )

    key = f"clip:{clip.platform}:{clip.conversation_id or clip.page_id}"
    checksum = digest(
        [
            {k: v for k, v in row.items() if k not in {"occurred_at", "editable"}}
            for row in payload["messages"]
        ]
    )
    target, pending = previous_messages(db, owner, clip, key, checksum)
    if clip.append_to and clip.append_to != target:
        raise ApiError(409, "clip_changed", "请重新核对收藏")
    if target and (not clip.append_to or (not pending and not clip.memo.strip())):
        row = db.get(Content, target)
        if not row or row.owner_id != owner or row.deleted_at:
            raise ApiError(409, "clip_trashed", "原收藏在回收站中，请先恢复")
        return ClipResult(
            content_id=target,
            version=row.version,
            added=0,
            status="partial" if pending else "duplicate",
            pending=pending,
        )

    messages = [
        clip.messages[i].model_copy(
            update={"gap": clip.messages[i].gap or (n > 0 and pending[n - 1] + 1 != i)}
        )
        for n, i in enumerate(pending)
    ]
    now = get_datetime_utc()
    url = (
        PLATFORMS[clip.platform][1] + clip.conversation_id
        if clip.conversation_id
        else None
    )
    blocks = render(clip, messages, url)
    if target:
        current = service.detail(db, owner, target)
        if current.version != clip.expected_version:
            raise ApiError(409, "version_conflict", "收藏已修改，请重新核对")
        note = service.update(
            db,
            owner,
            target,
            NoteSave(
                title=current.title,
                expected_version=current.version,
                body=Document(content=[*current.body.content, *blocks]),
            ),
            commit=False,
        )
    else:
        note = service.create(
            db,
            owner,
            ContentCreate(
                request_id=uuid4(),
                title=clip.title.strip(),
                body=Document(content=blocks),
                tag_ids=tag_ids(db, owner, clip.tags),
                folder_id=clip.folder_id,
            ),
            commit=False,
        )

    job = ImportJob(
        owner_id=owner,
        kind="conversation",
        idempotency_key=request,
        status="success",
        created_at=now,
        updated_at=now,
    )
    source = Source(
        owner_id=owner,
        kind="conversation",
        platform=clip.platform,
        external_id=clip.conversation_id,
        external_url=url,
        privacy_scope="private",
        created_at=now,
    )
    db.add_all([job, source])
    db.flush()
    version = SourceVersion(
        owner_id=owner,
        source_id=source.id,
        revision=1,
        checksum=checksum,
        metadata_json={
            "fragment": True,
            "request_hash": fingerprint,
            "added": len(messages),
            "version": note.version,
            "gaps": [i for i, m in enumerate(messages) if m.gap],
        },
        captured_at=now,
        created_at=now,
    )
    db.add(version)
    db.flush()
    item = ImportItem(
        owner_id=owner,
        job_id=job.id,
        source_version_id=version.id,
        content_id=note.id,
        status="success",
        item_key=key,
        source_hash=checksum,
        created_at=now,
        updated_at=now,
    )
    db.add(item)
    db.add(
        ContentSource(
            owner_id=owner,
            content_id=note.id,
            source_version_id=version.id,
            created_at=now,
            updated_at=now,
        )
    )
    db.flush()
    if messages:
        conversation = Conversation(
            owner_id=owner,
            import_item_id=item.id,
            source_version_id=version.id,
            platform=clip.platform,
            external_id=clip.conversation_id,
            title=clip.title,
            created_at=now,
            updated_at=now,
        )
        db.add(conversation)
        db.flush()
        for index, message in enumerate(messages):
            db.add(
                ConversationMessage(
                    owner_id=owner,
                    conversation_id=conversation.id,
                    sequence=index,
                    external_message_id=message.message_id,
                    role=message.role,
                    body=original(message),
                    occurred_at=message.occurred_at,
                    created_at=now,
                    updated_at=now,
                )
            )
    db.commit()
    return ClipResult(
        content_id=note.id, status="saved", version=note.version, added=len(messages)
    )
