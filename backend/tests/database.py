"""Shared PostgreSQL isolation for backend and browser tests."""

import os
import re
from collections.abc import Iterator
from contextlib import contextmanager
from pathlib import Path
from uuid import uuid4

from pydantic import PostgresDsn
from sqlalchemy import Connection, Engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema, DropSchema
from sqlmodel import SQLModel, create_engine

import app.models  # noqa: F401
from app.core.config import settings

TEST_DATABASE = "luma_test"


def configure_test_database() -> None:
    """在导入应用引擎前切换当前测试进程，保留本机连接凭据。"""
    url = make_url(str(settings.DATABASE_URL))
    local = url.host in {"localhost", "127.0.0.1", "::1"}
    test_container = (
        os.getenv("LUMA_TEST_COMPOSE") == "1"
        and Path("/.dockerenv").is_file()
        and url.host == "db"
        and url.database == TEST_DATABASE
    )
    if settings.FASTAPI_ENV != "development" or not (local or test_container):
        raise RuntimeError("Database tests require a local development database")
    # libpq 的连接参数可以覆盖 URL 中的主机、库名和 search_path。
    if set(url.query) - {"sslmode", "application_name", "connect_timeout"}:
        raise RuntimeError("Unsupported database options in test connection")
    settings.DATABASE_URL = PostgresDsn(
        url.set(database=TEST_DATABASE).render_as_string(hide_password=False)
    )


def _check_target(conn: Connection, schema: str | None = None) -> None:
    database, current = conn.execute(
        text("SELECT current_database(), current_schema()")
    ).one()
    if database != TEST_DATABASE or (schema and current != schema):
        raise RuntimeError("Unexpected test database or schema")


@contextmanager
def temporary_schema_engine() -> Iterator[Engine]:
    configure_test_database()
    url = make_url(str(settings.DATABASE_URL))
    schema = "luma_test_" + uuid4().hex
    admin_engine = create_engine(url)
    test_engine = create_engine(
        url, connect_args={"options": f"-c search_path={schema} -c timezone=UTC"}
    )
    created = False
    try:
        with admin_engine.begin() as conn:
            _check_target(conn)
            conn.execute(CreateSchema(schema))
        created = True
        with test_engine.begin() as conn:
            _check_target(conn, schema)
            SQLModel.metadata.create_all(conn)
        yield test_engine
    finally:
        test_engine.dispose()
        if created:
            assert re.fullmatch(r"luma_test_[0-9a-f]{32}", schema)
            with admin_engine.begin() as conn:
                _check_target(conn)
                conn.execute(DropSchema(schema, cascade=True))
        admin_engine.dispose()
