"""Run Studio browser tests against isolated local services."""

import os
import secrets
import socket
import subprocess
import sys
import threading
import time
from collections.abc import Iterator
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch
from urllib.request import urlopen

import uvicorn
from pydantic import SecretStr
from sqlmodel import Session

from app.core.config import settings
from tests.database import configure_test_database, temporary_schema_engine


def available_port() -> int:
    with socket.socket() as listener:
        listener.bind(("127.0.0.1", 0))
        return int(listener.getsockname()[1])


def wait_for(url: str) -> None:
    for _ in range(100):
        try:
            with urlopen(url, timeout=1) as response:
                if response.status == 200:
                    return
        except OSError:
            time.sleep(0.2)
    raise RuntimeError(f"Test server did not start: {url}")


def main() -> int:
    configure_test_database()
    backend_port, studio_port = available_port(), available_port()
    while studio_port == backend_port:
        studio_port = available_port()

    settings.FRONTEND_HOST = f"http://localhost:{studio_port}"
    # Use the isolated UI origin when constructing the app's CORS middleware.
    from app.api.deps import get_db
    from app.main import app
    from app.modules.accounts.service import initialize_superuser
    from app.modules.ai.model import ModelConfig
    from tests.modules.ai.studio import sample_chat

    api_url = f"http://localhost:{backend_port}"
    studio = Path(__file__).resolve().parents[2] / "frontend" / "studio"
    # Playwright 失败快照可能包含表单值，测试账号仅使用当轮临时密码。
    test_password = secrets.token_urlsafe(24)
    environment = {
        **os.environ,
        "FIRST_SUPERUSER_PASSWORD": test_password,
        "VITE_API_URL": api_url,
        "PLAYWRIGHT_BASE_URL": settings.FRONTEND_HOST,
    }
    if sys.platform == "win32":
        environment.setdefault("PLAYWRIGHT_BROWSER_CHANNEL", "msedge")

    with temporary_schema_engine() as engine:
        with (
            patch.object(settings, "FIRST_SUPERUSER_PASSWORD", test_password),
            Session(engine) as session,
        ):
            initialize_superuser(session)

        def isolated_session() -> Iterator[Session]:
            with Session(engine) as session:
                yield session

        app.dependency_overrides[get_db] = isolated_session
        server = uvicorn.Server(
            uvicorn.Config(
                app,
                host="127.0.0.1",
                port=backend_port,
                log_level="warning",
                access_log=False,
            )
        )
        thread = threading.Thread(target=server.run, daemon=True)
        vite: subprocess.Popen[bytes] | None = None
        try:
            with (
                TemporaryDirectory(prefix="luma-studio-attachments-") as store,
                patch.object(settings, "ATTACHMENT_STORAGE_DIR", Path(store)),
                patch("app.core.mail.send_email"),
                patch(
                    "app.modules.ai.router.resolve_model",
                    return_value=ModelConfig(
                        "DeepSeek", "test-model", SecretStr("fake")
                    ),
                ),
                patch("app.modules.ai.router.chat", sample_chat),
            ):
                thread.start()
                wait_for(f"{api_url}/api/v1/utils/health-check/")
                creation_flags = 0
                if sys.platform == "win32":
                    creation_flags = subprocess.CREATE_NO_WINDOW
                vite = subprocess.Popen(
                    [
                        "node",
                        "../../node_modules/vite/bin/vite.js",
                        "--host",
                        "localhost",
                        "--port",
                        str(studio_port),
                        "--strictPort",
                    ],
                    cwd=studio,
                    env=environment,
                    stdout=subprocess.DEVNULL,
                    stderr=subprocess.DEVNULL,
                    creationflags=creation_flags,
                )
                wait_for(settings.FRONTEND_HOST + "/login")
                return subprocess.run(
                    [
                        "node",
                        "../../node_modules/@playwright/test/cli.js",
                        "test",
                        "--workers=1",
                        *sys.argv[1:],
                    ],
                    cwd=studio,
                    env=environment,
                    check=False,
                ).returncode
        finally:
            if vite is not None:
                vite.terminate()
                vite.wait(timeout=10)
            server.should_exit = True
            if thread.is_alive():
                thread.join(timeout=10)
            app.dependency_overrides.pop(get_db, None)


if __name__ == "__main__":
    raise SystemExit(main())
