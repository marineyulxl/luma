"""organization 业务数据模型。"""

from typing import Self
from uuid import UUID

from pydantic import AwareDatetime, Field, model_validator

from app.core.schemas import ApiModel, Page


class NamedCreate(ApiModel):
    request_id: UUID
    name: str = Field(min_length=1)

    @model_validator(mode="after")
    def validate_name(self) -> Self:
        if not self.name.strip():
            raise ValueError("名称不能为空")
        return self


class SpaceCreate(NamedCreate):
    description: str = ""


class NamedPatch(ApiModel):
    name: str = ""
    expected_updated_at: AwareDatetime

    @model_validator(mode="after")
    def validate_patch(self) -> Self:
        if not self.model_fields_set - {"expected_updated_at"}:
            raise ValueError("至少提供一个修改字段")
        if "name" in self.model_fields_set and (not self.name.strip()):
            raise ValueError("名称不能为空")
        return self


class SpacePatch(NamedPatch):
    description: str = ""


class SpaceDetail(ApiModel):
    id: UUID
    name: str
    description: str
    sort_order: int
    content_count: int = Field(ge=0)
    category_count: int = Field(ge=0)
    updated_at: AwareDatetime


class SpacePage(Page[SpaceDetail]):
    pass


class OrderRequest(ApiModel):
    ordered_ids: list[UUID]
    expected_order: list[UUID]

    @model_validator(mode="after")
    def validate_unique(self) -> Self:
        if len(set(self.ordered_ids)) != len(self.ordered_ids) or len(
            set(self.expected_order)
        ) != len(self.expected_order):
            raise ValueError("排序列表不能重复")
        if set(self.ordered_ids) != set(self.expected_order):
            raise ValueError("排序只能调整同一集合，不能增加或移除空间")
        return self


class CategoryCreate(NamedCreate):
    parent_id: UUID | None = None


class CategoryPatch(NamedPatch):
    parent_id: UUID | None = None
    sort_order: int = 0


class CategoryDetail(ApiModel):
    id: UUID
    space_id: UUID
    parent_id: UUID | None
    name: str
    sort_order: int
    updated_at: AwareDatetime


class CategoryPage(Page[CategoryDetail]):
    pass


class TagPatch(NamedPatch):
    pass


class TagDetail(ApiModel):
    id: UUID
    name: str
    updated_at: AwareDatetime


class TagPage(Page[TagDetail]):
    pass
