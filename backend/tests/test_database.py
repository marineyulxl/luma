import re
from unittest.mock import Mock, patch

import pytest
from pydantic import PostgresDsn
from sqlalchemy import Engine, inspect, text
from sqlalchemy.engine import make_url

from app.core.config import settings
from app.core.db import engine
from tests.database import (
    _check_target,
    configure_test_database,
    temporary_schema_engine,
)


def test_database_isolation(database_engine: Engine) -> None:
    assert engine.url.database == "luma_test"
    with database_engine.connect() as conn:
        database, schema = conn.execute(
            text("select current_database(), current_schema()")
        ).one()
        assert database == "luma_test"
        assert re.fullmatch("luma_test_[0-9a-f]{32}", schema)
        assert conn.scalar(text("show search_path")) == schema
        assert inspect(conn).has_table("contents", schema=schema)


def test_cleanup_after_exception(database_engine: Engine) -> None:
    with pytest.raises(RuntimeError, match="test interrupted"):
        with temporary_schema_engine() as other, other.connect() as conn:
            schema = conn.scalar(text("select current_schema()"))
            assert schema and inspect(database_engine).has_schema(schema)
            raise RuntimeError("test interrupted")
    assert not inspect(database_engine).has_schema(schema)


def test_only_database_name_changes(monkeypatch: pytest.MonkeyPatch) -> None:
    url = PostgresDsn("postgresql+psycopg://example:a%40b@localhost:5433/luma")
    monkeypatch.setattr(settings, "DATABASE_URL", url)
    configure_test_database()
    assert make_url(str(settings.DATABASE_URL)) == make_url(str(url)).set(
        database="luma_test"
    )


@pytest.mark.parametrize(
    "target",
    [
        "other.example/luma",
        "db/luma_test",
        "localhost/luma?dbname=luma",
        "localhost/luma?host=other.example",
    ],
)
def test_reject_unsafe_target(monkeypatch: pytest.MonkeyPatch, target: str) -> None:
    monkeypatch.delenv("LUMA_TEST_COMPOSE", raising=False)
    monkeypatch.setattr(
        settings, "DATABASE_URL", PostgresDsn(f"postgresql+psycopg://{target}")
    )
    with pytest.raises(RuntimeError):
        configure_test_database()


@pytest.mark.parametrize(
    "target", [("luma", "luma_test_example"), ("luma_test", "public")]
)
def test_reject_unexpected_connection(target: tuple[str, str]) -> None:
    conn = Mock()
    conn.execute.return_value.one.return_value = target
    with pytest.raises(RuntimeError, match="Unexpected test"):
        _check_target(conn, "luma_test_example")


def test_compose_requires_dedicated_database(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("LUMA_TEST_COMPOSE", "1")
    with patch("tests.database.Path.is_file", return_value=True):
        monkeypatch.setattr(
            settings, "DATABASE_URL", PostgresDsn("postgresql+psycopg://db/app")
        )
        with pytest.raises(RuntimeError):
            configure_test_database()
        monkeypatch.setattr(
            settings, "DATABASE_URL", PostgresDsn("postgresql+psycopg://db/luma_test")
        )
        configure_test_database()


def test_block_non_development(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(settings, "FASTAPI_ENV", None)
    with pytest.raises(RuntimeError):
        configure_test_database()
