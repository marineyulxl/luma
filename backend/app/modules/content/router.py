from uuid import UUID

from fastapi import APIRouter, Query
from pydantic import BaseModel, Field
from sqlmodel import col, func, select

from app.api.deps import CurrentUser, SessionDep
from app.modules.content import service
from app.modules.content.models import Content, ContentBody
from app.modules.content.schemas import (
    ContentCreate,
    ContentDetail,
    ContentListItem,
    ContentPage,
    ContentSummary,
    Document,
)

router = APIRouter(tags=["content"])


@router.post("/contents", status_code=201, response_model_exclude_unset=True)
def create(db: SessionDep, user: CurrentUser, body: ContentCreate) -> ContentDetail:
    return service.create(db, user.id, body)


@router.get("/contents/{content_id}", response_model_exclude_unset=True)
def read(db: SessionDep, user: CurrentUser, content_id: UUID) -> ContentDetail:
    return service.detail(db, user.id, content_id)


@router.get("/contents", response_model_exclude_unset=True)
def list_notes(
    db: SessionDep,
    user: CurrentUser,
    space_id: UUID | None = None,
    category_id: UUID | None = None,
    offset: int = Query(0, ge=0),
    limit: int = Query(30, ge=1, le=100),
    include_preview: bool = False,
    title: str | None = Query(None, max_length=255),
) -> ContentPage:
    service.location(db, user.id, space_id, category_id)
    stmt = select(Content).where(
        Content.owner_id == user.id, Content.deleted_at.is_(None)
    )
    if category_id:
        stmt = stmt.where(Content.category_id == category_id)
    elif space_id:
        stmt = stmt.where(Content.space_id == space_id, Content.category_id.is_(None))
    if title and title.strip():
        stmt = stmt.where(col(Content.title).icontains(title.strip(), autoescape=True))
    rows = db.exec(
        stmt.order_by(Content.updated_at.desc(), Content.id.desc())
        .offset(offset)
        .limit(limit + 1)
    ).all()
    items = [
        ContentListItem(
            **row.model_dump(
                include=set(ContentSummary.model_fields) & set(Content.model_fields)
            ),
            display_name=row.title or "未命名笔记",
        )
        for row in rows[:limit]
    ]
    if include_preview and items:
        previews = dict(
            db.exec(
                select(
                    ContentBody.content_id, func.left(ContentBody.plain_text, 120)
                ).where(
                    ContentBody.owner_id == user.id,
                    col(ContentBody.content_id).in_([item.id for item in items]),
                )
            ).all()
        )
        for item in items:
            item.preview = " ".join(previews.get(item.id, "").split())
    return ContentPage(
        items=items,
        next_cursor=str(offset + limit) if len(rows) > limit else None,
    )


class NoteSave(BaseModel):
    title: str
    body: Document
    expected_version: int = Field(ge=1)


@router.patch("/contents/{content_id}", response_model_exclude_unset=True)
def update(
    db: SessionDep, user: CurrentUser, content_id: UUID, body: NoteSave
) -> ContentDetail:
    return service.update(db, user.id, content_id, body)
