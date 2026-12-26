from uuid import UUID

from fastapi import APIRouter, Query
from sqlmodel import col, func, or_, select

from app.api.deps import CurrentUser, SessionDep
from app.api.schemas import ApiError
from app.modules.content import history, placement, service, trash
from app.modules.content.models import Content, ContentBody, NoteRevision
from app.modules.content.schemas import (
    ContentCreate,
    ContentDetail,
    ContentListItem,
    ContentPage,
    ContentRestoreResult,
    ContentSummary,
    Document,
    NoteMove,
    NoteNode,
    NoteOutline,
    NoteSave,
    RevisionDetail,
    RevisionInfo,
    TrashPage,
    VersionRequest,
)
from app.modules.organization.models import ContentTag

router = APIRouter(tags=["content"])


@router.post("/contents", status_code=201, response_model_exclude_unset=True)
def create(db: SessionDep, user: CurrentUser, body: ContentCreate) -> ContentDetail:
    return service.create(db, user.id, body)


@router.get("/contents/outline")
def outline(db: SessionDep, user: CurrentUser) -> NoteOutline:
    return placement.outline(db, user.id)


@router.patch("/contents/{content_id}/location")
def move(
    db: SessionDep, user: CurrentUser, content_id: UUID, body: NoteMove
) -> NoteNode:
    return placement.move(db, user.id, content_id, body)


@router.get("/contents/{content_id}", response_model_exclude_unset=True)
def read(db: SessionDep, user: CurrentUser, content_id: UUID) -> ContentDetail:
    return service.detail(db, user.id, content_id)


@router.get("/contents", response_model_exclude_unset=True)
def list_notes(
    db: SessionDep,
    user: CurrentUser,
    space_id: UUID | None = None,
    category_id: UUID | None = None,
    unassigned: bool = False,
    oldest_first: bool = False,
    offset: int = Query(0, ge=0),
    limit: int = Query(30, ge=1, le=100),
    include_preview: bool = False,
    title: str | None = Query(None, max_length=255),
    q: str | None = Query(None, max_length=255),
    tag_id: UUID | None = None,
) -> ContentPage:
    if unassigned and (space_id or category_id):
        raise ApiError(422, "invalid_location", "未归入空间不能同时指定目录")
    placement.check_directory(db, user.id, space_id, category_id)
    stmt = select(Content).where(
        Content.owner_id == user.id, col(Content.deleted_at).is_(None)
    )
    if unassigned:
        stmt = stmt.where(col(Content.space_id).is_(None))
    if space_id:
        stmt = stmt.where(col(Content.parent_note_id).is_(None))
    if category_id:
        stmt = stmt.where(Content.category_id == category_id)
    elif space_id:
        stmt = stmt.where(
            Content.space_id == space_id, col(Content.category_id).is_(None)
        )
    if title and title.strip():
        stmt = stmt.where(col(Content.title).icontains(title.strip(), autoescape=True))
    if tag_id:
        stmt = stmt.join(ContentTag, col(ContentTag.content_id) == Content.id).where(
            ContentTag.owner_id == user.id, ContentTag.tag_id == tag_id
        )
    term = (q or "").strip()
    if term:
        stmt = stmt.join(ContentBody, col(ContentBody.content_id) == Content.id).where(
            ContentBody.owner_id == user.id,
            or_(
                col(Content.title).icontains(term, autoescape=True),
                col(ContentBody.plain_text).icontains(term, autoescape=True),
            ),
        )
    rows = db.exec(
        stmt.order_by(
            col(Content.updated_at).asc()
            if oldest_first
            else col(Content.updated_at).desc(),
            col(Content.id).asc() if oldest_first else col(Content.id).desc(),
        )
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
        start = (
            func.greatest(
                1,
                func.strpos(func.lower(ContentBody.plain_text), func.lower(term)) - 28,
            )
            if term
            else 1
        )
        previews = dict(
            db.exec(
                select(
                    ContentBody.content_id,
                    func.substr(
                        ContentBody.plain_text, start, max(120, len(term) + 56)
                    ),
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


@router.patch("/contents/{content_id}", response_model_exclude_unset=True)
def update(
    db: SessionDep, user: CurrentUser, content_id: UUID, body: NoteSave
) -> ContentDetail:
    return service.update(db, user.id, content_id, body)


@router.delete("/contents/{content_id}", status_code=204)
def discard(
    db: SessionDep,
    user: CurrentUser,
    content_id: UUID,
    expected_version: int = Query(ge=1),
) -> None:
    trash.discard(db, user.id, content_id, expected_version)


@router.get("/trash")
def list_trash(
    db: SessionDep,
    user: CurrentUser,
    limit: int = Query(30, ge=1, le=100),
    cursor: int = Query(0, ge=0),
) -> TrashPage:
    return trash.list_page(db, user.id, limit, cursor)


@router.get("/trash/{content_id}", response_model_exclude_unset=True)
def trashed_note(db: SessionDep, user: CurrentUser, content_id: UUID) -> ContentDetail:
    return service.detail(db, user.id, content_id, trashed=True)


@router.post("/trash/{content_id}/restore", response_model_exclude_unset=True)
def restore(
    db: SessionDep, user: CurrentUser, content_id: UUID, body: VersionRequest
) -> ContentRestoreResult:
    return trash.restore(db, user.id, content_id, body.expected_version)


@router.delete("/trash/{content_id}", status_code=204)
def purge(
    db: SessionDep,
    user: CurrentUser,
    content_id: UUID,
    expected_version: int = Query(ge=1),
) -> None:
    trash.purge(db, user.id, content_id, expected_version)


@router.get("/contents/{content_id}/history")
def history_list(
    db: SessionDep,
    user: CurrentUser,
    content_id: UUID,
    offset: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
) -> list[RevisionInfo]:
    from app.modules.organization.tags import require_note

    require_note(db, user.id, content_id)
    rows = db.exec(
        select(NoteRevision.version, NoteRevision.title, NoteRevision.created_at)
        .where(NoteRevision.owner_id == user.id, NoteRevision.content_id == content_id)
        .order_by(col(NoteRevision.version).desc())
        .offset(offset)
        .limit(limit)
    ).all()
    return [RevisionInfo(version=v, title=t, created_at=stamp) for v, t, stamp in rows]


@router.get(
    "/contents/{content_id}/history/{version}", response_model_exclude_unset=True
)
def history_detail(
    db: SessionDep, user: CurrentUser, content_id: UUID, version: int
) -> RevisionDetail:
    row = history.revision(db, user.id, content_id, version)
    return RevisionDetail(
        version=row.version,
        title=row.title,
        created_at=row.created_at,
        body=Document.model_validate(row.body_json),
    )


@router.post(
    "/contents/{content_id}/history/{version}/restore",
    response_model_exclude_unset=True,
)
def restore_revision(
    db: SessionDep,
    user: CurrentUser,
    content_id: UUID,
    version: int,
    body: VersionRequest,
) -> ContentDetail:
    row = history.revision(db, user.id, content_id, version)
    return service.update(
        db,
        user.id,
        content_id,
        NoteSave(
            title=row.title,
            body=Document.model_validate(row.body_json),
            expected_version=body.expected_version,
        ),
        restoring=True,
    )
