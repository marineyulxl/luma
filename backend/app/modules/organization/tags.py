from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import AwareDatetime
from sqlmodel import Session, col, select

from app.api.deps import CurrentUser, SessionDep
from app.api.schemas import ApiError
from app.core.time import get_datetime_utc
from app.modules.content.models import Content
from app.modules.organization.models import ContentTag, Tag
from app.modules.organization.schemas import TagCreate, TagDetail, TagPage, TagPatch
from app.modules.organization.service import lock_owner, name_key

router = APIRouter(tags=["organization"])


def view(tag: Tag) -> TagDetail:
    return TagDetail.model_validate(tag, from_attributes=True)


def owned(db: Session, owner: UUID, tag_id: UUID) -> Tag:
    tag = db.exec(select(Tag).where(Tag.owner_id == owner, Tag.id == tag_id)).first()
    if tag is None:
        raise ApiError(404, "not_found", "标签不存在")
    return tag


def check_name(db: Session, tag: Tag, name: str) -> None:
    key = name_key(name)
    duplicate = db.exec(
        select(Tag.id).where(
            Tag.owner_id == tag.owner_id, Tag.name_key == key, Tag.id != tag.id
        )
    ).first()
    if duplicate:
        raise ApiError(409, "name_conflict", "标签已存在")
    tag.name = name.strip()
    tag.name_key = key


def note_tags(db: Session, owner: UUID, note: UUID) -> list[UUID]:
    return list(
        db.exec(
            select(ContentTag.tag_id)
            .where(ContentTag.owner_id == owner, ContentTag.content_id == note)
            .order_by(col(ContentTag.tag_id))
        ).all()
    )


def require_note(db: Session, owner: UUID, note: UUID) -> None:
    if (
        db.exec(
            select(Content.id).where(
                Content.owner_id == owner,
                Content.id == note,
                col(Content.deleted_at).is_(None),
            )
        ).first()
        is None
    ):
        raise ApiError(404, "not_found", "笔记不存在")


@router.get("/tags", operation_id="tags_list")
def tags_list(
    db: SessionDep,
    user: CurrentUser,
    q: str = "",
    cursor: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=100),
) -> TagPage:
    query = select(Tag).where(Tag.owner_id == user.id)
    if q.strip():
        query = query.where(col(Tag.name_key).contains(name_key(q), autoescape=True))
    rows = db.exec(
        query.order_by(col(Tag.name_key)).offset(cursor).limit(limit + 1)
    ).all()
    return TagPage(
        items=[view(x) for x in rows[:limit]],
        next_cursor=str(cursor + limit) if len(rows) > limit else None,
    )


@router.post("/tags", status_code=201, operation_id="tags_create")
def tags_create(db: SessionDep, user: CurrentUser, body: TagCreate) -> TagDetail:
    lock_owner(db, user.id)
    existing = db.exec(
        select(Tag).where(
            Tag.owner_id == user.id, Tag.create_request_id == body.request_id
        )
    ).first()
    if existing:
        if existing.name != body.name.strip() or existing.color != body.color:
            raise ApiError(409, "request_conflict", "请求编号已被使用")
        return view(existing)
    now = get_datetime_utc()
    tag = Tag(
        name=body.name.strip(),
        name_key=name_key(body.name),
        owner_id=user.id,
        color=body.color,
        create_request_id=body.request_id,
        created_at=now,
        updated_at=now,
    )
    check_name(db, tag, body.name)
    db.add(tag)
    db.commit()
    return view(tag)


@router.patch("/tags/{tag_id}", operation_id="tags_update")
def tags_update(
    db: SessionDep, user: CurrentUser, tag_id: UUID, body: TagPatch
) -> TagDetail:
    lock_owner(db, user.id)
    tag = owned(db, user.id, tag_id)
    if tag.updated_at != body.expected_updated_at:
        raise ApiError(409, "version_conflict", "标签已变更")
    if "name" in body.model_fields_set:
        check_name(db, tag, body.name)
    if "color" in body.model_fields_set:
        tag.color = body.color
    tag.updated_at = get_datetime_utc()
    db.commit()
    return view(tag)


@router.delete("/tags/{tag_id}", status_code=204, operation_id="tags_delete")
def tags_delete(
    db: SessionDep, user: CurrentUser, tag_id: UUID, expected_updated_at: AwareDatetime
) -> None:
    lock_owner(db, user.id)
    tag = owned(db, user.id, tag_id)
    if tag.updated_at != expected_updated_at:
        raise ApiError(409, "version_conflict", "标签已变更")
    db.delete(tag)
    db.commit()


@router.get("/contents/{content_id}/tags", operation_id="note_tags")
def list_note_tags(db: SessionDep, user: CurrentUser, content_id: UUID) -> list[UUID]:
    require_note(db, user.id, content_id)
    return note_tags(db, user.id, content_id)


@router.put("/contents/{content_id}/tags/{tag_id}", operation_id="set_note_tag")
def set_note_tag(
    db: SessionDep, user: CurrentUser, content_id: UUID, tag_id: UUID, assigned: bool
) -> list[UUID]:
    lock_owner(db, user.id)
    require_note(db, user.id, content_id)
    owned(db, user.id, tag_id)
    current = db.exec(
        select(ContentTag).where(
            ContentTag.owner_id == user.id,
            ContentTag.content_id == content_id,
            ContentTag.tag_id == tag_id,
        )
    ).first()
    if assigned and current is None:
        db.add(
            ContentTag(
                created_at=get_datetime_utc(),
                owner_id=user.id,
                content_id=content_id,
                tag_id=tag_id,
            )
        )
    elif not assigned and current is not None:
        db.delete(current)
    db.commit()
    return note_tags(db, user.id, content_id)
