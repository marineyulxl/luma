"""会话签发、轮换与撤销。"""

import hashlib
import secrets
from datetime import UTC, datetime, timedelta
from uuid import UUID

from sqlmodel import Session, select

from app.core.config import settings
from app.modules.accounts.models import AuthSession


def digest(token: str) -> str:
    return hashlib.sha256(token.encode()).hexdigest()


def issue(session: Session, user_id: UUID) -> tuple[AuthSession, str]:
    token = secrets.token_urlsafe(48)
    row = AuthSession(
        user_id=user_id,
        token_hash=digest(token),
        expires_at=datetime.now(UTC)
        + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS),
    )
    session.add(row)
    session.commit()
    session.refresh(row)
    return row, token


def rotate(session: Session, token: str) -> tuple[AuthSession, str] | None:
    row = session.exec(
        select(AuthSession)
        .where(AuthSession.token_hash == digest(token))
        .with_for_update()
    ).first()
    if row is None or row.revoked or row.expires_at <= datetime.now(UTC):
        session.rollback()
        return None
    replacement = secrets.token_urlsafe(48)
    row.token_hash = digest(replacement)
    session.add(row)
    session.commit()
    return row, replacement


def revoke_all(session: Session, user_id: UUID) -> None:
    for row in session.exec(select(AuthSession).where(AuthSession.user_id == user_id)):
        row.revoked = True
        session.add(row)
