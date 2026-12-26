"""ingestion 业务数据模型。"""

from typing import Literal, Self
from uuid import UUID

from pydantic import AwareDatetime, Field, HttpUrl, model_validator

from app.core.schemas import ApiModel, Page
from app.modules.content.schemas import Document


class MarkdownImport(ApiModel):
    batch_id: UUID
    path: str = Field(min_length=1, max_length=2048)
    source: str = Field(max_length=2000000)
    title: str = Field(max_length=1024)
    body: Document


class MarkdownResult(ApiModel):
    content_id: UUID
    skipped: bool


class SourceDetail(ApiModel):
    id: UUID
    kind: Literal["manual", "file", "url", "chatgpt", "other"]
    platform: str | None
    external_id: str | None
    external_url: str | None
    created_at: AwareDatetime


class SourcePage(Page[SourceDetail]):
    pass


class SourceVersionDetail(ApiModel):
    id: UUID
    source_id: UUID
    revision: int = Field(ge=1)
    original_created_at: AwareDatetime | None
    original_updated_at: AwareDatetime | None
    captured_at: AwareDatetime
    raw_attachment_ids: list[UUID]


class SourceVersionPage(Page[SourceVersionDetail]):
    pass


class ImportPreviewRequest(ApiModel):
    request_id: UUID
    kind: Literal["files", "url", "chatgpt"]
    attachment_ids: list[UUID] = Field(default_factory=list)
    url: HttpUrl | None = None
    personal_summary: str = ""

    @model_validator(mode="after")
    def validate_input(self) -> Self:
        if self.kind == "url":
            if self.url is None or self.attachment_ids:
                raise ValueError("网页导入需要 URL，且不能同时提交文件")
        elif not self.attachment_ids or self.url is not None:
            raise ValueError("文件导入需要 attachment_ids，且不能同时提交 URL")
        if len(set(self.attachment_ids)) != len(self.attachment_ids):
            raise ValueError("attachment_ids 不能重复")
        return self


class ImportCandidate(ApiModel):
    item_key: str
    title: str
    preview_text: str
    message_count: int | None
    warnings: list[str]
    duplicate_content_id: UUID | None


class ImportPreviewDetail(ApiModel):
    id: UUID
    status: Literal["queued", "processing", "ready", "failed"]
    version: int = Field(ge=1)
    error_code: str | None
    expires_at: AwareDatetime


class ImportCandidatePage(Page[ImportCandidate]):
    pass


class ImportCreate(ApiModel):
    request_id: UUID
    preview_id: UUID
    preview_version: int = Field(ge=1)
    selected_item_keys: list[str] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_selection(self) -> Self:
        if len(set(self.selected_item_keys)) != len(self.selected_item_keys):
            raise ValueError("导入项目不能重复")
        return self


class ImportJobDetail(ApiModel):
    id: UUID
    status: Literal["queued", "processing", "success", "partial", "failed"]
    total: int = Field(ge=0)
    succeeded: int = Field(ge=0)
    failed: int = Field(ge=0)
    skipped: int = Field(ge=0)
    created_at: AwareDatetime
    updated_at: AwareDatetime


class ImportJobPage(Page[ImportJobDetail]):
    pass


class ImportItemDetail(ApiModel):
    id: UUID
    job_id: UUID
    source_version_id: UUID
    item_key: str
    status: Literal["queued", "processing", "success", "partial", "failed", "skipped"]
    content_id: UUID | None
    error_code: str | None
    error_detail: str | None
    normalized_document_id: UUID | None


class ImportItemPage(Page[ImportItemDetail]):
    pass


class RetryImportRequest(ApiModel):
    request_id: UUID
    item_ids: list[UUID] = Field(min_length=1)

    @model_validator(mode="after")
    def validate_unique(self) -> Self:
        if len(set(self.item_ids)) != len(self.item_ids):
            raise ValueError("重试项目不能重复")
        return self


class ReparseRequest(ApiModel):
    request_id: UUID
    source_version_id: UUID


class ProcessingDetail(ApiModel):
    id: UUID
    source_version_id: UUID
    status: Literal["queued", "processing", "success", "partial", "failed"]
    normalized_document_id: UUID | None
    error_code: str | None
    warnings: list[str]


class NormalizedDocumentDetail(ApiModel):
    id: UUID
    source_version_id: UUID
    body: Document
    plain_text: str
    warnings: list[str]


class ApplyParsedRequest(ApiModel):
    request_id: UUID
    normalized_document_id: UUID
    expected_version: int = Field(ge=1)


class ConversationDetail(ApiModel):
    id: UUID
    source_version_id: UUID
    platform: str
    external_id: str | None
    title: str
    occurred_at: AwareDatetime | None


class ConversationMessage(ApiModel):
    id: UUID
    sequence: int = Field(ge=0)
    external_message_id: str | None
    parent_external_id: str | None
    role: str
    text: str
    attachment_ids: list[UUID]
    occurred_at: AwareDatetime | None


class ConversationMessagePage(Page[ConversationMessage]):
    pass
