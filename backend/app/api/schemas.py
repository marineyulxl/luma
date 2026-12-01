from typing import Literal

from pydantic import AwareDatetime, BaseModel, ConfigDict
from sqlmodel import SQLModel

"API 共用的响应格式。"


class HealthResponse(BaseModel):
    status: Literal["ok"] = "ok"


class ErrorDetail(BaseModel):
    field: str
    message: str


class ErrorResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    code: str
    message: str
    details: list[ErrorDetail] = []
    current_version: int | None = None
    current_updated_at: AwareDatetime | None = None


class Message(SQLModel):
    message: str
