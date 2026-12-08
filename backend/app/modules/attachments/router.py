from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, File, Form, Response, UploadFile

from app.api.deps import CurrentUser, SessionDep
from app.api.schemas import ErrorResponse
from app.modules.attachments import service
from app.modules.attachments.schemas import AttachmentDetail

router = APIRouter(prefix="/attachments", tags=["attachments"])


@router.post(
    "",
    status_code=201,
    responses={
        200: {"model": AttachmentDetail},
        409: {"model": ErrorResponse},
        413: {"model": ErrorResponse},
        415: {"model": ErrorResponse},
    },
    operation_id="attachments_upload",
)
def upload_attachment(
    db: SessionDep,
    user: CurrentUser,
    request_id: Annotated[UUID, Form()],
    file: Annotated[UploadFile, File()],
    response: Response,
) -> AttachmentDetail:
    data = file.file.read(service.MAX_IMAGE_BYTES + 1)
    row, created = service.save_image(
        db, user.id, request_id, file.filename or "", data
    )
    response.status_code = 201 if created else 200
    return AttachmentDetail.model_validate(row, from_attributes=True)


@router.get(
    "/{attachment_id}/download",
    response_class=Response,
    responses={
        200: {
            "content": {
                media_type: {"schema": {"type": "string", "format": "binary"}}
                for media_type in sorted(service.IMAGE_MEDIA_TYPES)
            }
        },
        404: {"model": ErrorResponse},
    },
    operation_id="attachments_download",
)
def download_attachment(
    db: SessionDep, user: CurrentUser, attachment_id: UUID
) -> Response:
    data, media_type = service.read_image(db, user.id, attachment_id)
    return Response(
        content=data,
        media_type=media_type,
        headers={
            "Cache-Control": "private, no-store",
            "X-Content-Type-Options": "nosniff",
        },
    )


@router.delete(
    "/{attachment_id}",
    status_code=204,
    responses={404: {"model": ErrorResponse}, 409: {"model": ErrorResponse}},
    operation_id="attachments_delete",
)
def delete_attachment(db: SessionDep, user: CurrentUser, attachment_id: UUID) -> None:
    service.delete_image(db, user.id, attachment_id)
