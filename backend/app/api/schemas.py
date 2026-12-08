from datetime import datetime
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


class ApiError(Exception):
    def __init__(
        self,
        status: int,
        code: str,
        message: str,
        *,
        updated_at: datetime | None = None,
    ) -> None:
        super().__init__(message)
        self.status = status
        self.payload = ErrorResponse(
            code=code, message=message, current_updated_at=updated_at
        )
