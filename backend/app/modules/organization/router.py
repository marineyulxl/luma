from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Query, Response
from pydantic import AwareDatetime

from app.api.deps import CurrentUser, SessionDep
from app.api.schemas import ErrorResponse
from app.modules.organization import service
from app.modules.organization.schemas import (
    CategoryCreate,
    CategoryDetail,
    CategoryPage,
    CategoryPatch,
    OrderRequest,
    SpaceCreate,
    SpaceDetail,
    SpacePage,
    SpacePatch,
)

router = APIRouter(tags=["organization"])
Limit = Annotated[int, Query(ge=1, le=100)]
Cursor = Annotated[str | None, Query(max_length=512)]


@router.get("/spaces", operation_id="spaces_list")
def spaces_list(
    db: SessionDep, user: CurrentUser, limit: Limit = 30, cursor: Cursor = None
) -> SpacePage:
    return service.list_spaces(db, user.id, limit, cursor)


@router.post(
    "/spaces",
    status_code=201,
    responses={200: {"model": SpaceDetail}},
    operation_id="spaces_create",
)
def spaces_create(
    db: SessionDep, user: CurrentUser, body: SpaceCreate, response: Response
) -> SpaceDetail:
    row, created = service.create_space(db, user.id, body)
    response.status_code = 201 if created else 200
    return service.space_details(db, user.id, [row])[0]


@router.put(
    "/spaces/order",
    status_code=204,
    responses={409: {"model": ErrorResponse}},
    operation_id="spaces_reorder",
)
def spaces_reorder(db: SessionDep, user: CurrentUser, body: OrderRequest) -> None:
    service.reorder_spaces(db, user.id, body)


@router.get("/spaces/{space_id}", operation_id="spaces_detail")
def spaces_detail(db: SessionDep, user: CurrentUser, space_id: UUID) -> SpaceDetail:
    return service.space_details(
        db, user.id, [service.space_for(db, user.id, space_id)]
    )[0]


@router.patch("/spaces/{space_id}", operation_id="spaces_update")
def spaces_update(
    db: SessionDep, user: CurrentUser, space_id: UUID, body: SpacePatch
) -> SpaceDetail:
    row = service.space_for(db, user.id, space_id, lock=True)
    service.update_directory(db, row, body)
    return service.space_details(db, user.id, [row])[0]


@router.delete("/spaces/{space_id}", status_code=204, operation_id="spaces_delete")
def spaces_delete(
    db: SessionDep,
    user: CurrentUser,
    space_id: UUID,
    expected_updated_at: AwareDatetime,
) -> None:
    service.lock_owner(db, user.id)
    service.delete_directory(
        db, service.space_for(db, user.id, space_id, lock=True), expected_updated_at
    )


@router.get("/spaces/{space_id}/categories", operation_id="categories_list")
def categories_list(
    db: SessionDep,
    user: CurrentUser,
    space_id: UUID,
    limit: Limit = 30,
    cursor: Cursor = None,
) -> CategoryPage:
    return service.list_categories(db, user.id, space_id, limit, cursor)


@router.post(
    "/spaces/{space_id}/categories",
    status_code=201,
    responses={200: {"model": CategoryDetail}},
    operation_id="categories_create",
)
def categories_create(
    db: SessionDep,
    user: CurrentUser,
    space_id: UUID,
    body: CategoryCreate,
    response: Response,
) -> CategoryDetail:
    row, created = service.create_category(db, user.id, space_id, body)
    response.status_code = 201 if created else 200
    return service.category_detail(row)


@router.get("/categories/{category_id}", operation_id="categories_detail")
def categories_detail(
    db: SessionDep, user: CurrentUser, category_id: UUID
) -> CategoryDetail:
    return service.category_detail(service.category_for(db, user.id, category_id))


@router.patch(
    "/categories/{category_id}",
    responses={409: {"model": ErrorResponse}},
    operation_id="categories_update",
)
def categories_update(
    db: SessionDep, user: CurrentUser, category_id: UUID, body: CategoryPatch
) -> CategoryDetail:
    row = service.lock_category_in_space(db, user.id, category_id)
    service.update_directory(db, row, body)
    return service.category_detail(row)


@router.delete(
    "/categories/{category_id}", status_code=204, operation_id="categories_delete"
)
def categories_delete(
    db: SessionDep,
    user: CurrentUser,
    category_id: UUID,
    expected_updated_at: AwareDatetime,
) -> None:
    row = service.lock_category_in_space(db, user.id, category_id)
    service.delete_directory(db, row, expected_updated_at)
