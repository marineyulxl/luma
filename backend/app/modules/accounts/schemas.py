import uuid
from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    AfterValidator,
    AwareDatetime,
    BaseModel,
    EmailStr,
    SecretStr,
)
from pydantic import Field as ValidationField
from pydantic_core import PydanticCustomError
from sqlmodel import Field, SQLModel

from app.core.schemas import ApiModel


def validate_password_text(value: str) -> str:
    if not value.strip():
        raise PydanticCustomError("password_blank", "密码不能全部为空白字符")
    if len(value) < 15 and not (
        any(char.isalpha() for char in value) and any(char.isdigit() for char in value)
    ):
        raise PydanticCustomError(
            "password_complexity",
            "8–14 位密码需要同时包含字母和数字，15 位以上允许任意组合",
        )
    return value


PasswordText = Annotated[
    str,
    ValidationField(min_length=8, max_length=128),
    AfterValidator(validate_password_text),
]


class UserBase(SQLModel):
    username: str | None = Field(default=None, unique=True, index=True, max_length=32)
    email: EmailStr | None = Field(
        default=None, unique=True, index=True, max_length=255
    )
    is_active: bool = True
    is_superuser: bool = False
    full_name: str | None = Field(default=None, max_length=255)


class UserCreate(UserBase):
    password: PasswordText


class UserRegister(SQLModel):
    username: str = ValidationField(
        min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_]+$"
    )
    password: PasswordText
    full_name: str | None = Field(default=None, max_length=255)


class UserUpdate(SQLModel):
    email: EmailStr | None = Field(default=None, max_length=255)
    is_active: bool | None = None
    is_superuser: bool | None = None
    full_name: str | None = Field(default=None, max_length=255)
    password: PasswordText | None = None


class UserUpdateMe(SQLModel):
    full_name: str | None = Field(default=None, max_length=255)
    email: EmailStr | None = Field(default=None, max_length=255)


class UpdatePassword(SQLModel):
    current_password: str = Field(min_length=8, max_length=128)
    new_password: PasswordText


class UserPublic(UserBase):
    id: uuid.UUID
    created_at: datetime | None = None


class UsersPublic(SQLModel):
    data: list[UserPublic]
    count: int


class Token(SQLModel):
    access_token: str
    token_type: str = "bearer"


class TokenPayload(SQLModel):
    sub: str | None = None


class NewPassword(SQLModel):
    token: str
    new_password: PasswordText


class PrivateUserCreate(BaseModel):
    email: str
    password: PasswordText
    full_name: str
    is_verified: bool = False


def validate_new_password(password: SecretStr) -> SecretStr:
    validate_password_text(password.get_secret_value())
    return password


PasswordValue = Annotated[
    SecretStr,
    ValidationField(min_length=8, max_length=128),
    AfterValidator(validate_new_password),
]


class AccountDetail(ApiModel):
    id: UUID
    username: str
    display_name: str


class LoginRequest(ApiModel):
    username: str = ValidationField(min_length=1, max_length=1024)
    password: SecretStr = ValidationField(max_length=128)


class SessionDetail(ApiModel):
    account: AccountDetail
    expires_at: AwareDatetime
    access_token: str
    token_type: Literal["Bearer"] = "Bearer"
    access_expires_in: int = ValidationField(gt=0)


class AccountPatch(ApiModel):
    display_name: str = ValidationField(min_length=1)


class PasswordChange(ApiModel):
    current_password: SecretStr
    new_password: PasswordValue
