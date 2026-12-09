import hashlib
import json
from uuid import UUID

from sqlmodel import Session, select

from app.api.schemas import ApiError
from app.modules.content.models import Content, ContentBody
from app.modules.content.schemas import ContentCreate, ContentDetail
from app.modules.organization.service import category_for, lock_owner, space_for


def location(db, owner, space, category, lock=False):
    if space:
        space_for(db, owner, space, lock=lock)
    if category:
        row = category_for(db, owner, category, lock=lock)
        if row.space_id != space:
            raise ApiError(422, "invalid_location", "分类不属于指定空间")


def detail(db: Session, owner: UUID, content_id: UUID) -> ContentDetail:
    row = db.exec(
        select(Content).where(
            Content.id == content_id,
            Content.owner_id == owner,
            Content.deleted_at.is_(None),
        )
    ).first()
    if row is None:
        raise ApiError(404, "not_found", "笔记不存在")
    body = db.exec(
        select(ContentBody).where(
            ContentBody.content_id == row.id, ContentBody.owner_id == owner
        )
    ).one()
    return ContentDetail(
        **row.model_dump(
            include=set(ContentDetail.model_fields) & set(Content.model_fields)
        ),
        display_name=row.title or "未命名笔记",
        body=body.body_json,
        tag_ids=[],
        attachment_ids=[],
    )


def create(db: Session, owner: UUID, body: ContentCreate):
    if body.tag_ids or body.attachment_ids:
        raise ApiError(422, "unsupported", "本次仅支持文字笔记")
    digest = hashlib.sha256(
        json.dumps(body.model_dump(mode="json"), sort_keys=True).encode()
    ).hexdigest()
    try:
        lock_owner(db, owner)
        existing = db.exec(
            select(Content).where(
                Content.owner_id == owner, Content.create_request_id == body.request_id
            )
        ).first()
        if existing:
            if existing.create_request_hash != digest:
                raise ApiError(409, "request_conflict", "请求编号已被使用")
            return detail(db, owner, existing.id)
        location(db, owner, body.space_id, body.category_id, True)
        row = Content(
            owner_id=owner,
            create_request_id=body.request_id,
            create_request_hash=digest,
            title=body.title,
            space_id=body.space_id,
            category_id=body.category_id,
            content_type=body.content_type,
        )
        db.add(row)
        db.flush()

        def text(node):
            return node.get("text", "") + "\n".join(
                text(n) for n in node.get("content", [])
            )

        document = {**body.body.model_dump(exclude_unset=True), "type": "doc"}
        db.add(
            ContentBody(
                owner_id=owner,
                content_id=row.id,
                body_json=document,
                plain_text=text(document),
            )
        )
        db.commit()
        return detail(db, owner, row.id)
    except Exception:
        db.rollback()
        raise


def update(db: Session, owner: UUID, content_id: UUID, body):
    try:
        lock_owner(db, owner)
        row = db.exec(
            select(Content)
            .where(
                Content.owner_id == owner,
                Content.id == content_id,
                Content.deleted_at.is_(None),
            )
            .with_for_update()
        ).first()
        if row is None:
            raise ApiError(404, "not_found", "笔记不存在")
        if row.version != body.expected_version:
            raise ApiError(409, "version_conflict", "笔记已变更，请重新打开")
        stored = db.exec(
            select(ContentBody).where(
                ContentBody.content_id == content_id, ContentBody.owner_id == owner
            )
        ).one()
        from app.core.time import get_datetime_utc

        row.title = body.title
        row.version += 1
        row.updated_at = get_datetime_utc()
        stored.body_json = {**body.body.model_dump(exclude_unset=True), "type": "doc"}

        def text(node):
            return node.get("text", "") + "\n".join(
                text(n) for n in node.get("content", [])
            )

        stored.plain_text = text(stored.body_json)
        stored.updated_at = row.updated_at
        db.add(row)
        db.add(stored)
        db.commit()
        return detail(db, owner, content_id)
    except Exception:
        db.rollback()
        raise
