"""笔记层级和归属。与正文共用账号锁，各自检查独立版本。"""

from uuid import UUID

import sqlalchemy as sa
from sqlmodel import Session, col, select

from app.api.schemas import ApiError
from app.modules.content.models import Content
from app.modules.content.schemas import (
    CategoryNode,
    ContentCreate,
    NoteMove,
    NoteNode,
    NoteOutline,
)
from app.modules.organization.models import Category
from app.modules.organization.service import category_for, lock_owner, space_for


def check_directory(
    db: Session,
    owner: UUID,
    space: UUID | None,
    category: UUID | None,
    *,
    lock: bool = False,
) -> None:
    if space:
        space_for(db, owner, space, lock=lock)
    if category:
        row = category_for(db, owner, category, lock=lock)
        if row.space_id != space:
            raise ApiError(422, "invalid_location", "分类不属于指定空间")


def _locked_note(db: Session, owner: UUID, note_id: UUID) -> Content:
    note = db.exec(
        select(Content)
        .where(
            Content.owner_id == owner,
            Content.id == note_id,
            col(Content.deleted_at).is_(None),
        )
        .with_for_update()
    ).first()
    if note is None:
        raise ApiError(404, "not_found", "笔记不存在")
    return note


def check_target(db: Session, owner: UUID, body: ContentCreate | NoteMove) -> None:
    check_directory(db, owner, body.space_id, body.category_id, lock=True)
    if body.parent_note_id:
        parent = _locked_note(db, owner, body.parent_note_id)
        if (parent.space_id, parent.category_id) != (body.space_id, body.category_id):
            raise ApiError(409, "location_conflict", "父笔记位置已变更，请重新选择")


def outline(db: Session, owner: UUID) -> NoteOutline:
    # Only load the metadata needed for navigation, never full documents.
    notes = (
        db.connection()
        .execute(
            sa.select(
                col(Content.id),
                col(Content.title),
                col(Content.version),
                col(Content.space_id),
                col(Content.category_id),
                col(Content.parent_note_id),
                col(Content.location_version),
            )
            .where(col(Content.owner_id) == owner, col(Content.deleted_at).is_(None))
            .order_by(col(Content.created_at).desc(), col(Content.id))
        )
        .all()
    )
    categories = db.exec(
        select(Category.id, Category.name, Category.space_id, Category.parent_id)
        .where(Category.owner_id == owner)
        .order_by(col(Category.sort_order), col(Category.id))
    ).all()
    return NoteOutline(
        notes=[NoteNode.model_validate(n, from_attributes=True) for n in notes],
        categories=[
            CategoryNode.model_validate(c, from_attributes=True) for c in categories
        ],
    )


def move(db: Session, owner: UUID, note_id: UUID, body: NoteMove) -> NoteNode:
    try:
        lock_owner(db, owner)
        check_target(db, owner, body)
        note = _locked_note(db, owner, note_id)
        if note.location_version != body.expected_location_version:
            raise ApiError(409, "location_conflict", "笔记位置已变更，请重新选择")
        if (note.space_id, note.category_id, note.parent_note_id) != (
            body.space_id,
            body.category_id,
            body.parent_note_id,
        ):
            table = Content.metadata.tables[Content.__tablename__]
            c = table.c
            tree = (
                sa.select(c.id)
                .where(c.owner_id == owner, c.id == note_id)
                .cte("subtree", recursive=True)
            )
            tree = tree.union(
                sa.select(c.id)
                .join(tree, c.parent_note_id == tree.c.id)
                .where(c.owner_id == owner)
            )
            if body.parent_note_id and db.scalar(
                select(tree.c.id).where(tree.c.id == body.parent_note_id)
            ):
                raise ApiError(422, "location_cycle", "不能移到自己或子笔记下")
            # One statement moves all descendants while keeping their direct parents.
            db.exec(
                sa.update(table)
                .where(c.owner_id == owner, c.id.in_(select(tree.c.id)))
                .values(
                    space_id=body.space_id,
                    category_id=body.category_id,
                    parent_note_id=sa.case(
                        (c.id == note_id, body.parent_note_id), else_=c.parent_note_id
                    ),
                    location_version=c.location_version + 1,
                )
            )
            db.refresh(note)
        result = NoteNode.model_validate(note, from_attributes=True)
        db.commit()
        return result
    except Exception:
        db.rollback()
        raise
