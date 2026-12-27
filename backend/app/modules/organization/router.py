from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response
from pydantic import AwareDatetime

from app.api.deps import CurrentUser, SessionDep
from app.api.schemas import ErrorResponse
from app.modules.organization import service
from app.modules.organization.schemas import (
    FolderCreate,
    FolderDetail,
    FolderPage,
    FolderPatch,
)

router = APIRouter(tags=["organization"])
Limit = Annotated[int, Query(ge=1, le=100)]
Cursor = Annotated[str | None, Query(max_length=512)]


@router.get("/folders", operation_id="folders_list")
def folders_list(
    db: SessionDep,
    user: CurrentUser,
    limit: Limit = 30,
    cursor: Cursor = None,
) -> FolderPage:
    return service.list_folders(db, user.id, limit, cursor)


@router.post(
    "/folders",
    status_code=201,
    responses={200: {"model": FolderDetail}},
    operation_id="folders_create",
)
def folders_create(
    db: SessionDep,
    user: CurrentUser,
    body: FolderCreate,
    response: Response,
) -> FolderDetail:
    row, created = service.create_folder(db, user.id, body)
    response.status_code = 201 if created else 200
    return service.folder_detail(row)


@router.get("/folders/{folder_id}", operation_id="folders_detail")
def folders_detail(db: SessionDep, user: CurrentUser, folder_id: UUID) -> FolderDetail:
    return service.folder_detail(service.folder_for(db, user.id, folder_id))


@router.patch(
    "/folders/{folder_id}",
    responses={409: {"model": ErrorResponse}},
    operation_id="folders_update",
)
def folders_update(
    db: SessionDep, user: CurrentUser, folder_id: UUID, body: FolderPatch
) -> FolderDetail:
    service.lock_owner(db, user.id)
    row = service.folder_for(db, user.id, folder_id, lock=True)
    service.update_directory(db, row, body)
    return service.folder_detail(row)


@router.delete("/folders/{folder_id}", status_code=204, operation_id="folders_delete")
def folders_delete(
    db: SessionDep,
    user: CurrentUser,
    folder_id: UUID,
    expected_updated_at: AwareDatetime,
) -> None:
    service.lock_owner(db, user.id)
    row = service.folder_for(db, user.id, folder_id, lock=True)
    service.delete_directory(db, row, expected_updated_at)
