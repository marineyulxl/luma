"""导出与备份恢复的契约模型，业务服务尚未实现。"""

from typing import Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, Field, model_validator

from app.core.schemas import ApiModel, Page


class ExportCreate(ApiModel):
    request_id: UUID
    content_ids: list[UUID] = Field(min_length=1)
    include_metadata: bool = True

    @model_validator(mode="after")
    def validate_unique(self) -> Self:
        if len(set(self.content_ids)) != len(self.content_ids):
            raise ValueError("导出记录不能重复")
        return self


class JobDetail(ApiModel):
    id: UUID
    kind: Literal["markdown_export", "backup", "restore"]
    status: Literal["queued", "processing", "success", "failed"]
    error_code: str | None
    error_detail: str | None
    warnings: list[str]
    created_at: AwareDatetime
    updated_at: AwareDatetime


class JobPage(Page[JobDetail]):
    pass


class RequestIdentity(ApiModel):
    request_id: UUID


class BackupInspectionRequest(ApiModel):
    attachment_id: UUID


class BackupInspection(ApiModel):
    id: UUID
    attachment_id: UUID
    format_version: str
    checksum: str
    content_count: int = Field(ge=0)
    attachment_count: int = Field(ge=0)
    thread_count: int = Field(ge=0)
    compatible: bool
    workspace_empty: bool
    warnings: list[str]
    expires_at: AwareDatetime


class RestoreCreate(ApiModel):
    request_id: UUID
    inspection_id: UUID
    expected_checksum: str
