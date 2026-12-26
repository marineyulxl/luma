"""Database tests use temporary schemas instead of application tables."""

from collections.abc import Generator
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlmodel import Session

from app.core.config import settings
from app.modules.accounts.service import initialize_superuser
from tests.database import configure_test_database, temporary_schema_engine
from tests.helpers import get_superuser_token_headers
from tests.modules.accounts.factories import authentication_token_from_email

configure_test_database()


@pytest.fixture(scope="session")
def database_engine() -> Generator[Engine]:
    with temporary_schema_engine() as engine:
        yield engine


@pytest.fixture(scope="session")
def db(database_engine: Engine) -> Generator[Session]:
    with Session(database_engine) as session:
        initialize_superuser(session)
        yield session


@pytest.fixture(scope="module")
def client(database_engine: Engine, db: Session) -> Generator[TestClient]:
    from app.api.deps import get_db
    from app.main import app

    def isolated_session() -> Generator[Session]:
        with Session(database_engine) as session:
            yield session

    previous = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = isolated_session
    try:
        with (
            patch("app.core.mail.send_email"),
            TestClient(app, headers={"Origin": settings.FRONTEND_HOST}) as test_client,
        ):
            yield test_client
    finally:
        if previous is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = previous


@pytest.fixture
def superuser_token_headers(client: TestClient) -> dict[str, str]:
    return get_superuser_token_headers(client)


@pytest.fixture
def normal_user_token_headers(client: TestClient, db: Session) -> dict[str, str]:
    return authentication_token_from_email(
        client=client, email=settings.EMAIL_TEST_USER, db=db
    )
