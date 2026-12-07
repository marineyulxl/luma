import pytest
from fastapi.testclient import TestClient
from pydantic import ValidationError

from app.core.config import settings
from app.modules.accounts.schemas import (
    NewPassword,
    UpdatePassword,
    UserCreate,
    UserUpdate,
)


@pytest.mark.parametrize("password", ["abcdefgh", "12345678", " " * 15])
def test_new_password_policy_is_shared(password: str) -> None:
    for model, payload in (
        (UserCreate, {"password": password, "username": "test"}),
        (UserUpdate, {"password": password}),
        (NewPassword, {"token": "test", "new_password": password}),
        (UpdatePassword, {"current_password": "oldpass123", "new_password": password}),
    ):
        with pytest.raises(ValidationError):
            model.model_validate(payload)


@pytest.mark.parametrize("password", ["abc12345", "这是一个包含中文和空格的 长密码"])
def test_valid_password_is_preserved(password: str) -> None:
    assert UserCreate(username="test", password=password).password == password


def test_password_validation_response_omits_submitted_input(client: TestClient) -> None:
    password = "onlyletters"
    response = client.post(
        f"{settings.API_V1_STR}/reset-password/",
        json={"token": "test", "new_password": password},
    )
    assert response.status_code == 422
    assert password not in response.text
