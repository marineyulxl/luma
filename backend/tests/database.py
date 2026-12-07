"""Shared PostgreSQL isolation for backend and browser tests."""

import re
from collections.abc import Iterator
from contextlib import contextmanager
from uuid import uuid4

from sqlalchemy import Engine
from sqlalchemy.engine import make_url
from sqlalchemy.schema import CreateSchema, DropSchema
from sqlmodel import SQLModel, create_engine

from app.core.config import settings


@contextmanager
def temporary_schema_engine() -> Iterator[Engine]:
    url = make_url(str(settings.DATABASE_URL))
    if settings.FASTAPI_ENV != "development" or url.host not in {
        "localhost",
        "127.0.0.1",
        "::1",
    }:
        raise RuntimeError("Database tests require a local development database")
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
