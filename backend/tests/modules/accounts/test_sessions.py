"""验证刷新轮换、退出撤销和来源校验。"""

from datetime import UTC, datetime, timedelta
from importlib import import_module
from unittest.mock import patch
from uuid import uuid4

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from fastapi.testclient import TestClient
from sqlalchemy import Engine, text
from sqlmodel import Session, select

from app.core.config import settings
from app.modules.accounts.login_limit import LoginLimiter
from app.modules.accounts.models import AuthSession
from app.modules.accounts.session_service import digest


def test_rotation_and_logout(client: TestClient) -> None:
    prefix = settings.API_V1_STR
    login = client.post(
        f"{prefix}/login/access-token",
        data={
            "username": settings.FIRST_SUPERUSER,
            "password": settings.FIRST_SUPERUSER_PASSWORD,
        },
    )
    assert login.status_code == 200
    assert "httponly" in login.headers["set-cookie"].lower()
    assert "refresh_token" not in login.json()
    original = client.cookies.get("luma_refresh")
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    refreshed = client.post(f"{prefix}/login/refresh")
    assert refreshed.status_code == 200
    assert client.cookies.get("luma_refresh") != original
    assert (
        client.post(
            f"{prefix}/login/refresh", headers={"Cookie": f"luma_refresh={original}"}
        ).status_code
        == 401
    )
    assert client.post(f"{prefix}/login/logout").status_code == 200
    assert client.get(f"{prefix}/users/me", headers=headers).status_code == 401
    assert client.post(f"{prefix}/login/refresh").status_code == 401


def test_untrusted_origin(client: TestClient) -> None:
    for path in ("access-token", "refresh", "logout"):
        result = client.post(
            f"{settings.API_V1_STR}/login/{path}",
            headers={"Origin": "https://untrusted.example"},
            data={"username": "x", "password": "x"},
        )
        assert result.status_code == 403


@pytest.mark.parametrize("expiry", ["idle", "absolute"])
def test_session_expiry(client: TestClient, db: Session, expiry: str) -> None:
    prefix = settings.API_V1_STR
    login = client.post(
        f"{prefix}/login/access-token",
        data={
            "username": settings.FIRST_SUPERUSER,
            "password": settings.FIRST_SUPERUSER_PASSWORD,
        },
    )
    assert login.status_code == 200
    cookie = client.cookies.get("luma_refresh")
    assert cookie is not None
    row = db.exec(
        select(AuthSession).where(AuthSession.token_hash == digest(cookie))
    ).one()
    if expiry == "idle":
        row.last_refreshed_at = datetime.now(UTC) - timedelta(
            days=settings.REFRESH_TOKEN_IDLE_DAYS
        )
    else:
        row.expires_at = datetime.now(UTC) - timedelta(seconds=1)
    db.add(row)
    db.commit()
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}
    assert client.get(f"{prefix}/users/me", headers=headers).status_code == 401
    assert client.post(f"{prefix}/login/refresh").status_code == 401


def test_login_rate_limit_returns_retry_after(client: TestClient) -> None:
    with patch(
        "app.modules.accounts.auth_router.login_limiter", LoginLimiter(attempts=1)
    ):
        path = f"{settings.API_V1_STR}/login/access-token"
        data = {"username": "unknown-test-account", "password": "invalid-password"}
        assert client.post(path, data=data).status_code == 400
        result = client.post(path, data=data)
        assert result.status_code == 429
        assert int(result.headers["Retry-After"]) > 0


def test_idle_migration_preserves_existing_sessions(database_engine: Engine) -> None:
    migration = import_module(
        "app.alembic.versions.e4b8c1d2a709_session_idle_expiration"
    )
    owner, session_id = uuid4(), uuid4()
    with database_engine.connect() as conn:
        assert conn.scalar(text("SELECT current_schema()")).startswith("luma_test_")
        with Operations.context(MigrationContext.configure(conn)):
            migration.downgrade()
            conn.execute(
                text(
                    'INSERT INTO "user" (id, username, hashed_password, is_active, is_superuser) VALUES (:id, :name, :password, true, false)'
                ),
                {"id": owner, "name": owner.hex, "password": "unused-test-hash"},
            )
            expires = datetime.now(UTC) + timedelta(days=1)
            conn.execute(
                text(
                    "INSERT INTO auth_session (id, user_id, token_hash, expires_at, revoked) VALUES (:id, :owner, :hash, :expires, false)"
                ),
                {
                    "id": session_id,
                    "owner": owner,
                    "hash": uuid4().hex,
                    "expires": expires,
                },
            )
            migration.upgrade()
        row = conn.execute(
            text(
                "SELECT expires_at, last_refreshed_at FROM auth_session WHERE id = :id"
            ),
            {"id": session_id},
        ).one()
        assert row.expires_at == expires
        assert row.last_refreshed_at is not None
