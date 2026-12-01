"""Site 公开响应契约模型，业务服务尚未实现。"""

from typing import Literal

from pydantic import AwareDatetime, Field

from app.core.schemas import ApiModel, Page


class PublicContentSummary(ApiModel):
    slug: str
    title: str
    excerpt: str
    published_at: AwareDatetime
    updated_at: AwareDatetime


class PublicContentPage(Page[PublicContentSummary]):
    pass


class PublicLink(ApiModel):
    name: str
    key: str


class PublicLinkPage(Page[PublicLink]):
    pass


class PublicRelation(ApiModel):
    title: str
    slug: str
    relation_type: str


class PublicNodeAttributes(ApiModel):
    attachment_key: str | None = None
    url: str | None = None
    level: int | None = None
    language: str | None = None
    start: int | None = None
    colspan: int | None = None
    rowspan: int | None = None
    colwidth: list[int] | None = None
    align: str | None = None
    alt: str | None = None
    title: str | None = None
    href: str | None = None


class PublicMark(ApiModel):
    type: Literal["bold", "italic", "strike", "code", "link", "underline"]
    attrs: PublicNodeAttributes = Field(default_factory=PublicNodeAttributes)


class PublicEditorNode(ApiModel):
    type: Literal[
        "paragraph",
        "heading",
        "text",
        "bulletList",
        "orderedList",
        "listItem",
        "blockquote",
        "codeBlock",
        "hardBreak",
        "horizontalRule",
        "table",
        "tableRow",
        "tableCell",
        "tableHeader",
        "image",
        "file",
        "htmlEmbed",
        "externalEmbed",
    ]
    text: str | None = None
    attrs: PublicNodeAttributes = Field(default_factory=PublicNodeAttributes)
    marks: list[PublicMark] = Field(default_factory=list)
    content: list[PublicEditorNode] = Field(default_factory=list)


class PublicDocument(ApiModel):
    type: Literal["doc"] = "doc"
    content: list[PublicEditorNode]


class PublicContentDetail(PublicContentSummary):
    body: PublicDocument
    relations: list[PublicRelation]
    attachment_keys: list[str]
    tags: list[PublicLink]
    category: PublicLink | None


class SitemapEntry(ApiModel):
    path: str
    last_modified_at: AwareDatetime


class SitemapPage(Page[SitemapEntry]):
    pass


class PublicSiteDetail(ApiModel):
    display_name: str
    content_base_path: Literal["/knowledge"] = "/knowledge"
