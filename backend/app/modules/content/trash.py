"""Owner-scoped transitions between live notes and the trash."""

from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from uuid import UUID

from sqlalchemy.exc import IntegrityError
from sqlmodel import Session, col, select, update

from app.api.schemas import ApiError
from app.core.db import is_reference_violation
from app.core.time import get_datetime_utc
from app.modules.attachments.models import ContentAttachment
from app.modules.attachments.service import remove_image_file, stage_image_deletion
from app.modules.content import service
from app.modules.content.models import Content
from app.modules.content.schemas import (
    ContentRestoreResult,
    ContentSummary,
    TrashItem,
    TrashPage,
)
from app.modules.ingestion.models import ImportItem
from app.modules.organization.service import lock_owner


def list_page(db: Session, owner: UUID, limit: int, offset: int) -> TrashPage:
    rows = db.exec(
        select(Content)
        .where(col(Content.owner_id) == owner, col(Content.deleted_at).is_not(None))
        .order_by(col(Content.deleted_at).desc(), col(Content.id).desc())
        .offset(offset)
        .limit(limit + 1)
    ).all()
    return TrashPage(
        items=[
            TrashItem(
                content=ContentSummary(
                    **note.model_dump(
                        include=set(ContentSummary.model_fields)
                        & set(Content.model_fields)
                    ),
                    display_name=note.title or "未命名笔记",
                ),
                deleted_at=note.deleted_at,
            )
            for note in rows[:limit]
            if note.deleted_at is not None
        ],
        next_cursor=str(offset + limit) if len(rows) > limit else None,
    )


@contextmanager
def _transition(
    db: Session, owner: UUID, note_id: UUID, version: int, *, trashed: bool
) -> Iterator[Content]:
    try:
        lock_owner(db, owner)
        note = db.exec(
            select(Content)
            .where(col(Content.owner_id) == owner, Content.id == note_id)
            .with_for_update()
        ).first()
        if note is None or (note.deleted_at is not None) != trashed:
            raise ApiError(404, "not_found", "笔记不存在")
        if note.version != version:
            raise ApiError(409, "version_conflict", "笔记已变更，请刷新后重试")
        yield note
        db.commit()
    except Exception:
        db.rollback()
        raise


def discard(db: Session, owner: UUID, note_id: UUID, version: int) -> None:
    with _transition(db, owner, note_id, version, trashed=False) as note:
        # Delete one note only. Its live children stay in the same directory.
        db.exec(
            update(Content)
            .where(
                col(Content.owner_id) == owner,
                col(Content.parent_note_id) == note_id,
                col(Content.deleted_at).is_(None),
            )
            .values(
                parent_note_id=note.parent_note_id,
                location_version=col(Content.location_version) + 1,
            )
        )
        note.deleted_at = get_datetime_utc()
        note.version += 1


def restore(
    db: Session, owner: UUID, note_id: UUID, version: int
) -> ContentRestoreResult:
    with _transition(db, owner, note_id, version, trashed=True) as note:
        # Directory foreign keys are restrictive. A parent note may itself be in the trash.
        changed = False
        if note.parent_note_id is not None:
            parent = db.exec(
                select(Content).where(
                    col(Content.owner_id) == owner,
                    Content.id == note.parent_note_id,
                    col(Content.deleted_at).is_(None),
                )
            ).first()
            if parent is None or (parent.space_id, parent.category_id) != (
                note.space_id,
                note.category_id,
            ):
                note.parent_note_id = None
                note.location_version += 1
                changed = True
        note.deleted_at = None
        note.version += 1
        db.flush()
        result = ContentRestoreResult(
            content=service.detail(db, owner, note_id),
            location_changed=changed,
            publication_status="draft",
        )
    return result


def _unused_images(db: Session, owner: UUID, images: list[UUID]) -> list[Path]:
    paths = []
    for image in images:
        # Directory icons and original imports are protected by restrictive FKs.
        try:
            with db.begin_nested():
                path = stage_image_deletion(db, owner, image)
                db.flush()
        except ApiError as exc:
            if exc.payload.code != "reference_conflict":
                raise
        except IntegrityError as exc:
            if not is_reference_violation(exc):
                raise
        else:
            paths.append(path)
    return paths


def purge(db: Session, owner: UUID, note_id: UUID, version: int) -> None:
    with _transition(db, owner, note_id, version, trashed=True) as note:
        images = db.exec(
            select(ContentAttachment.attachment_id)
            .where(
                ContentAttachment.owner_id == owner,
                ContentAttachment.content_id == note_id,
                col(ContentAttachment.role).in_(
                    [service.BODY_IMAGE_ROLE, "history_image"]
                ),
            )
            .order_by(col(ContentAttachment.attachment_id))
        ).all()
        # A separately trashed child must remain recoverable after its parent is purged.
        db.exec(
            update(Content)
            .where(
                col(Content.owner_id) == owner, col(Content.parent_note_id) == note_id
            )
            .values(
                parent_note_id=None, location_version=col(Content.location_version) + 1
            )
        )
        db.exec(
            update(ImportItem)
            .where(
                col(ImportItem.owner_id) == owner, col(ImportItem.content_id) == note_id
            )
            .values(content_id=None)
        )
        db.delete(note)
        db.flush()
        paths = _unused_images(db, owner, sorted(set(images)))
    for path in paths:
        remove_image_file(path)
