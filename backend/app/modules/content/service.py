import hashlib
import json
from uuid import UUID

from sqlmodel import Session, col, select

from app.api.schemas import ApiError
from app.core.time import get_datetime_utc
from app.modules.attachments.models import Attachment, ContentAttachment
from app.modules.attachments.service import IMAGE_MEDIA_TYPES
from app.modules.content.models import Content, ContentBody
from app.modules.content.schemas import ContentCreate, ContentDetail, Document
from app.modules.organization.service import category_for, lock_owner, space_for


def location(db, owner, space, category, lock=False):
    if space:
        space_for(db, owner, space, lock=lock)
    if category:
        row = category_for(db, owner, category, lock=lock)
        if row.space_id != space:
            raise ApiError(422, "invalid_location", "分类不属于指定空间")


# Attachments inserted into the editable document have their own role; future
# source-attachment roles must survive edits to the note body.
BODY_IMAGE_ROLE = "body_image"


def sync_body_images(
    db: Session, owner: UUID, content_id: UUID, body: Document
) -> None:
    wanted = body.image_ids()
    if wanted:
        ready = db.exec(
            select(Attachment.id)
            .where(
                Attachment.owner_id == owner,
                col(Attachment.id).in_(wanted),
                Attachment.status == "ready",
                col(Attachment.mime_type).in_(IMAGE_MEDIA_TYPES),
            )
            .order_by(col(Attachment.id))
            .with_for_update()
        ).all()
        if set(ready) != wanted:
            raise ApiError(404, "note_image_unavailable", "正文图片不存在或已不可用")

    current = db.exec(
        select(ContentAttachment).where(
            ContentAttachment.owner_id == owner,
            ContentAttachment.content_id == content_id,
            ContentAttachment.role == BODY_IMAGE_ROLE,
        )
    ).all()
    for reference in current:
        if reference.attachment_id not in wanted:
            db.delete(reference)
    for attachment_id in wanted - {reference.attachment_id for reference in current}:
        db.add(
            ContentAttachment(
                owner_id=owner,
                content_id=content_id,
                attachment_id=attachment_id,
                role=BODY_IMAGE_ROLE,
            )
        )


def plain_text(node):
    return node.get("text", "") + "\n".join(
        plain_text(child) for child in node.get("content", [])
    )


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
        attachment_ids=sorted(Document.model_validate(body.body_json).image_ids()),
    )


def create(db: Session, owner: UUID, body: ContentCreate):
    if body.tag_ids or body.attachment_ids:
        raise ApiError(
            422, "unsupported", "请将图片插入正文，暂不支持独立标签或附件关联"
        )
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

        sync_body_images(db, owner, row.id, body.body)
        document = {**body.body.model_dump(exclude_unset=True), "type": "doc"}
        db.add(
            ContentBody(
                owner_id=owner,
                content_id=row.id,
                body_json=document,
                plain_text=plain_text(document),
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
        sync_body_images(db, owner, row.id, body.body)
        row.title = body.title
        row.version += 1
        row.updated_at = get_datetime_utc()
        stored.body_json = {**body.body.model_dump(exclude_unset=True), "type": "doc"}

        stored.plain_text = plain_text(stored.body_json)
        stored.updated_at = row.updated_at
        db.add(row)
        db.add(stored)
        db.commit()
        return detail(db, owner, content_id)
    except Exception:
        db.rollback()
        raise
