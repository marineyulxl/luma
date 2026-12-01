"""Verify the single model registry without connecting to PostgreSQL."""

from sqlalchemy.dialects import postgresql
from sqlalchemy.schema import CreateIndex, CreateTable
from sqlmodel import SQLModel

from app.modules.accounts.models import User
from app.modules.content.models import Content


def test_business_models_use_the_template_account_and_metadata():
    tables = SQLModel.metadata.tables
    assert User.__table__.metadata is Content.__table__.metadata
    assert not {"users", "sessions", "refresh_tokens"} & tables.keys()
    for table in tables.values():
        if "owner_id" not in table.c:
            continue
        assert "user.id" in {
            fk.target_fullname for fk in table.c.owner_id.foreign_keys
        }, table.name


def test_all_models_and_indexes_compile_for_postgresql():
    for table in SQLModel.metadata.sorted_tables:
        assert str(CreateTable(table).compile(dialect=postgresql.dialect()))
        for index in table.indexes:
            assert str(CreateIndex(index).compile(dialect=postgresql.dialect()))
