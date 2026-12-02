"""验证刷新轮换、退出撤销和来源校验。"""

from fastapi.testclient import TestClient

from app.core.config import settings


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
