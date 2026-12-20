from psycopg.errors import ForeignKeyViolation, RestrictViolation
from sqlalchemy.exc import IntegrityError
from sqlmodel import create_engine

import app.models  # noqa: F401
from app.core.config import settings

engine = create_engine(str(settings.DATABASE_URL), pool_pre_ping=True)


def is_reference_violation(error: IntegrityError) -> bool:
    return isinstance(error.orig, (ForeignKeyViolation, RestrictViolation))
