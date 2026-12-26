"""笔记快照的持久化调度，周期和停笔任务共享同一到期时间。"""

import asyncio
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import datetime, timedelta
from uuid import UUID

from fastapi import FastAPI
from sqlalchemy.dialects.postgresql import insert
from sqlmodel import Session, col, select

from app.api.deps import get_db
from app.api.schemas import ApiError
from app.core.db import engine
from app.core.time import get_datetime_utc
from app.modules.attachments.models import ContentAttachment
from app.modules.content.models import Content, ContentBody, NoteRevision
from app.modules.content.schemas import Document
from app.modules.organization.service import lock_owner

IDLE = timedelta(minutes=2)
PERIOD = timedelta(minutes=10)
IMAGE_ROLE = "history_image"


def snapshot(db: Session, row: Content, body: ContentBody, now: datetime) -> None:
    """调用者已锁定所有者。图片直到整篇笔记永久删除才释放。"""
    body.history_due = None
    body.history_start = now
    latest = db.exec(
        select(NoteRevision)
        .where(NoteRevision.owner_id == row.owner_id, NoteRevision.content_id == row.id)
        .order_by(col(NoteRevision.version).desc())
        .limit(1)
    ).first()
    if latest and latest.title == row.title and latest.body_json == body.body_json:
        return
    assert isinstance(body.body_json, dict)
    db.add(
        NoteRevision(
            owner_id=row.owner_id,
            content_id=row.id,
            version=row.version,
            title=row.title,
            body_json=body.body_json,
            created_at=now,
        )
    )
    images = Document.model_validate(body.body_json).image_ids()
    if images:
        db.exec(
            insert(ContentAttachment)
            .values(
                [
                    {
                        "owner_id": row.owner_id,
                        "content_id": row.id,
                        "attachment_id": image,
                        "role": IMAGE_ROLE,
                    }
                    for image in sorted(images)
                ]
            )
            .on_conflict_do_nothing()
        )


def schedule(body: ContentBody, now: datetime) -> None:
    if body.history_start is None or now - body.updated_at >= IDLE:
        body.history_start = now
    body.history_due = min(now + IDLE, body.history_start + PERIOD)


def revision(db: Session, owner: UUID, note: UUID, version: int) -> NoteRevision:
    result = db.exec(
        select(NoteRevision)
        .join(Content, col(Content.id) == NoteRevision.content_id)
        .where(
            Content.owner_id == owner,
            col(Content.deleted_at).is_(None),
            NoteRevision.owner_id == owner,
            NoteRevision.content_id == note,
            NoteRevision.version == version,
        )
    ).first()
    if result is None:
        raise ApiError(404, "not_found", "历史版本不存在")
    return result


def collect_due(db: Session, now: datetime) -> None:
    pending = db.exec(
        select(ContentBody.owner_id, ContentBody.content_id)
        .where(col(ContentBody.history_due) <= now)
        .order_by(col(ContentBody.history_due))
        .limit(100)
    ).all()
    for owner, note in pending:
        lock_owner(db, owner)
        pair = db.exec(
            select(Content, ContentBody)
            .join(ContentBody, col(ContentBody.content_id) == Content.id)
            .where(
                Content.owner_id == owner,
                Content.id == note,
                ContentBody.owner_id == owner,
                col(ContentBody.history_due) <= now,
            )
        ).first()
        if pair:
            snapshot(db, pair[0], pair[1], now)
        db.commit()


def _collect() -> None:
    with Session(engine) as db:
        collect_due(db, get_datetime_utc())


async def _worker() -> None:
    while True:
        await asyncio.sleep(10)
        try:
            await asyncio.to_thread(_collect)
        except Exception:
            logging.getLogger(__name__).exception("笔记历史任务失败，下一轮重试")


@asynccontextmanager
async def lifespan(app: FastAPI) -> AsyncIterator[None]:
    # 隔离测试覆盖 get_db，不能从后台绕过覆盖访问开发库。
    if get_db in app.dependency_overrides:
        yield
        return
    async with asyncio.TaskGroup() as group:
        worker = group.create_task(_worker())
        try:
            yield
        finally:
            worker.cancel()
