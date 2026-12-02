"""Database tests use temporary schemas instead of application tables."""

import re
from collections.abc import Generator
from unittest.mock import patch
from uuid import uuid4

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import Engine
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema, DropSchema
from sqlmodel import Session, SQLModel, create_engine

from app.api.deps import get_db
from app.core.config import settings
from app.main import app
from app.modules.accounts.service import initialize_superuser
from tests.helpers import get_superuser_token_headers
from tests.modules.accounts.factories import authentication_token_from_email


@pytest.fixture(scope="session")
def database_engine() -> Generator[Engine]:
    url = make_url(str(settings.DATABASE_URL))
    if settings.FASTAPI_ENV != "development" or url.host not in {
        "localhost",
        "127.0.0.1",
        "::1",
    }:
        pytest.fail("Database tests require a local development database")
    schema = "luma_test_" + uuid4().hex
    admin_engine = create_engine(url)
    test_engine = create_engine(
        url, connect_args={"options": f"-c search_path={schema} -c timezone=UTC"}
    )
    created = False
    try:
        with admin_engine.begin() as conn:
            conn.execute(CreateSchema(schema))
        created = True
        SQLModel.metadata.create_all(test_engine)
        yield test_engine
    finally:
        test_engine.dispose()
        if created:
            assert re.fullmatch(r"luma_test_[0-9a-f]{32}", schema)
            with admin_engine.begin() as conn:
                conn.execute(DropSchema(schema, cascade=True))
        admin_engine.dispose()


@pytest.fixture(scope="session")
def db(database_engine: Engine) -> Generator[Session]:
    with Session(database_engine) as session:
        initialize_superuser(session)
        yield session


@pytest.fixture(scope="module")
def client(database_engine: Engine, db: Session) -> Generator[TestClient]:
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
