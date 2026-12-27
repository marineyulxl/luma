"""organization 业务数据模型。"""

from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import (
    AfterValidator,
    AwareDatetime,
    Field,
    StringConstraints,
    model_validator,
)
from pydantic_core import PydanticCustomError

from app.core.schemas import ApiModel, Page


class EmojiIcon(ApiModel):
    kind: Literal["emoji"]
    value: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1)]


class BuiltinIcon(ApiModel):
    kind: Literal["builtin"]
    value: str = Field(pattern=r"^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$")


class ImageIcon(ApiModel):
    kind: Literal["image"]
    attachment_id: UUID


DirectoryIcon = Annotated[
    EmojiIcon | BuiltinIcon | ImageIcon, Field(discriminator="kind")
]


def validate_directory_name(name: str) -> str:
    if not name.strip():
        raise PydanticCustomError("name_blank", "名称不能为空")
    return name


DirectoryName = Annotated[str, AfterValidator(validate_directory_name)]


class NamedCreate(ApiModel):
    request_id: UUID
    name: DirectoryName


class NamedPatch(ApiModel):
    name: DirectoryName = ""
    expected_updated_at: AwareDatetime

    @model_validator(mode="after")
    def validate_patch(self) -> Self:
        if not self.model_fields_set - {"expected_updated_at"}:
            raise PydanticCustomError("empty_update", "至少提供一个修改字段")
        return self


class FolderCreate(NamedCreate):
    description: str = ""
    parent_id: UUID | None = None
    icon: DirectoryIcon | None = None


class FolderPatch(NamedPatch):
    description: str = ""
    parent_id: UUID | None = None
    sort_order: int = Field(default=0, ge=0)
    expected_target_order: list[UUID] = Field(default_factory=list)
    icon: DirectoryIcon | None = None

    @model_validator(mode="after")
    def validate_order(self) -> Self:
        moving = bool({"parent_id", "sort_order"} & self.model_fields_set)
        has_order = "expected_target_order" in self.model_fields_set
        if moving != has_order:
            raise PydanticCustomError(
                "missing_sibling_order", "移动或排序时必须同时提供目标同级顺序"
            )
        if len(set(self.expected_target_order)) != len(self.expected_target_order):
            raise PydanticCustomError("duplicate_sibling_order", "目标同级顺序不能重复")
        if "sort_order" in self.model_fields_set and self.sort_order > len(
            self.expected_target_order
        ):
            raise PydanticCustomError(
                "invalid_order_position", "排序位置超出目标同级范围"
            )
        return self


class FolderDetail(ApiModel):
    id: UUID
    description: str
    parent_id: UUID | None
    name: str
    icon: DirectoryIcon | None
    sort_order: int
    updated_at: AwareDatetime


class FolderPage(Page[FolderDetail]):
    pass


TagColor = Annotated[str, StringConstraints(pattern=r"^#[a-fA-F0-9]{6}$")]


class TagCreate(NamedCreate):
    color: TagColor = "#2563eb"


class TagPatch(NamedPatch):
    color: TagColor = "#2563eb"


class TagDetail(ApiModel):
    color: TagColor
    id: UUID
    name: str
    updated_at: AwareDatetime


class TagPage(Page[TagDetail]):
    pass
