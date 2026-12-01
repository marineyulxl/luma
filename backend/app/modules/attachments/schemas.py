"""attachments 业务数据模型。"""

from typing import Literal
from uuid import UUID

from pydantic import AwareDatetime, Field, HttpUrl

from app.core.schemas import ApiModel, Page


class AttachmentDetail(ApiModel):
    id: UUID
    original_name: str
    mime_type: str
    byte_size: int = Field(ge=0)
    sha256: str | None
    status: Literal["pending", "ready", "failed"]
    created_at: AwareDatetime


class AttachmentPage(Page[AttachmentDetail]):
    pass


class EmbedView(ApiModel):
    url: HttpUrl
    sandbox: str
    expires_at: AwareDatetime
    fallback_url: HttpUrl
