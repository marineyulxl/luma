from sqlmodel import create_engine

import app.models  # noqa: F401
from app.core.config import settings

engine = create_engine(str(settings.DATABASE_URL), pool_pre_ping=True)
