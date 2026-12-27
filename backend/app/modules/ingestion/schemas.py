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


class ClipMessage(ApiModel):
    role: Literal["user", "assistant", "unknown"]
    text: str = Field(min_length=1, max_length=200_000)
    message_id: str | None = Field(default=None, pattern=r"^[a-zA-Z0-9_-]{1,128}$")
    occurred_at: AwareDatetime | None = None
    gap: bool = False
    missing_media: bool = False


class ConversationClip(ApiModel):
    request_id: UUID
    account_id: UUID
    platform: Literal["doubao", "chatgpt"]
    conversation_id: str | None = Field(default=None, pattern=r"^[a-zA-Z0-9_-]{1,128}$")
    page_id: UUID
    title: str = Field(min_length=1, max_length=255)
    messages: list[ClipMessage] = Field(min_length=1, max_length=500)
    memo: str = Field(default="", max_length=4000)
    space_id: UUID | None = None
    category_id: UUID | None = None
    tags: list[str] = Field(default_factory=list, max_length=30)
    append_to: UUID | None = None
    expected_version: int | None = Field(default=None, ge=1)

    @model_validator(mode="after")
    def valid_clip(self) -> Self:
        ids = [m.message_id for m in self.messages if m.message_id]
        fields = [self.title, *self.tags, *(m.text for m in self.messages)]
        if (
            len(set(ids)) != len(ids)
            or any(not s.strip() or "\0" in s for s in fields)
            or any(len(tag) > 80 for tag in self.tags)
            or "\0" in self.memo
            or sum(len(s.encode()) for s in fields) > 2_000_000
            or (self.category_id is not None and self.space_id is None)
            or (self.append_to is None) != (self.expected_version is None)
        ):
            raise ValueError("请核对收藏内容、目录和消息编号")
        return self


class ClipResult(ApiModel):
    content_id: UUID
    status: Literal["saved", "duplicate", "partial"]
    version: int
    added: int
    pending: list[int] = Field(default_factory=list)
