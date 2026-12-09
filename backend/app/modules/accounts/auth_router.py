from datetime import timedelta
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from fastapi.responses import HTMLResponse
from fastapi.security import OAuth2PasswordRequestForm
from sqlmodel import select

from app.api.deps import CurrentUser, SessionDep, get_current_active_superuser
from app.api.schemas import Message
from app.core import mail, security
from app.core.config import settings
from app.modules.accounts import service, session_service
from app.modules.accounts.emails import generate_reset_password_email
from app.modules.accounts.login_limit import login_limiter
from app.modules.accounts.models import AuthSession, User
from app.modules.accounts.schemas import NewPassword, Token, UserPublic, UserUpdate
from app.modules.accounts.service import (
    generate_password_reset_token,
    verify_password_reset_token,
)

router = APIRouter(tags=["login"])


@router.post(
    "/login/access-token",
    responses={
        429: {
            "description": "登录请求频率超过限制",
            "headers": {"Retry-After": {"schema": {"type": "integer"}}},
        }
    },
)
def login_access_token(
    request: Request,
    response: Response,
    session: SessionDep,
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
) -> Token:
    """
    OAuth2 compatible token login, get an access token for future requests
    """
    check_origin(request)
    source = request.client.host if request.client else "unknown"
    retry_after = login_limiter.reserve(source)
    if retry_after is not None:
        raise HTTPException(
            status_code=429,
            detail="登录请求过于频繁，请稍后重试",
            headers={"X-Error-Code": "rate_limited", "Retry-After": str(retry_after)},
        )
    user = service.authenticate(
        session=session, email=form_data.username, password=form_data.password
    )
    if not user:
        raise HTTPException(
            status_code=400,
            detail="账号或密码错误",
            headers={"X-Error-Code": "invalid_credentials"},
        )
    elif not user.is_active:
        raise HTTPException(
            status_code=400,
            detail="Inactive user",
            headers={"X-Error-Code": "inactive_user"},
        )
    login_limiter.clear(source)
    row, refresh = session_service.issue(session, user.id)
    set_refresh_cookie(response, refresh)
    return session_token(row)


def session_token(row: AuthSession) -> Token:
    access_token_expires = timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)
    return Token(
        access_token=security.create_access_token(
            row.user_id, expires_delta=access_token_expires, session_id=str(row.id)
        )
    )


@router.post("/login/test-token", response_model=UserPublic)
def test_token(current_user: CurrentUser) -> User:
    """
    Test access token
    """
    return current_user


@router.post("/password-recovery/{email}")
def recover_password(email: str, session: SessionDep) -> Message:
    """
    Password Recovery
    """
    user = service.get_user_by_email(session=session, email=email)
    if user:
        password_reset_token = generate_password_reset_token(email=email)
        email_data = generate_reset_password_email(
            email_to=email, email=email, token=password_reset_token
        )
        mail.send_email(
            email_to=email,
            subject=email_data.subject,
            html_content=email_data.html_content,
        )
    return Message(
        message="If that email is registered, we sent a password recovery link"
    )


@router.post("/reset-password/")
def reset_password(session: SessionDep, body: NewPassword) -> Message:
    """
    Reset password
    """
    email = verify_password_reset_token(token=body.token)
    if not email:
        raise HTTPException(
            status_code=400,
            detail="Invalid token",
            headers={"X-Error-Code": "invalid_token"},
        )
    user = service.get_user_by_email(session=session, email=email)
    if not user:
        raise HTTPException(
            status_code=400,
            detail="Invalid token",
            headers={"X-Error-Code": "invalid_token"},
        )
    elif not user.is_active:
        raise HTTPException(
            status_code=400,
            detail="Inactive user",
            headers={"X-Error-Code": "inactive_user"},
        )
    user_in_update = UserUpdate(password=body.new_password)
    service.update_user(session=session, db_user=user, user_in=user_in_update)
    return Message(message="Password updated successfully")


@router.post(
    "/password-recovery-html-content/{email}",
    dependencies=[Depends(get_current_active_superuser)],
    response_class=HTMLResponse,
)
def recover_password_html_content(email: str, session: SessionDep) -> HTMLResponse:
    """
    HTML Content for Password Recovery
    """
    user = service.get_user_by_email(session=session, email=email)
    if not user:
        raise HTTPException(
            status_code=404,
            detail="The user with this username does not exist in the system.",
        )
    password_reset_token = generate_password_reset_token(email=email)
    email_data = generate_reset_password_email(
        email_to=email, email=email, token=password_reset_token
    )
    return HTMLResponse(
        content=email_data.html_content, headers={"subject:": email_data.subject}
    )


COOKIE_NAME = "luma_refresh"
COOKIE_PATH = f"{settings.API_V1_STR}/login"


def check_origin(request: Request) -> None:
    origin = request.headers.get("origin")
    if origin != settings.FRONTEND_HOST:
        raise HTTPException(status_code=403, detail="Untrusted origin")


def set_refresh_cookie(response: Response, token: str) -> None:
    response.set_cookie(
        COOKIE_NAME,
        token,
        httponly=True,
        secure=settings.FASTAPI_ENV != "development",
        samesite="strict",
        path=COOKIE_PATH,
        max_age=settings.REFRESH_TOKEN_EXPIRE_DAYS * 86400,
    )


@router.post("/login/refresh", response_model=Token)
def refresh_token(request: Request, response: Response, session: SessionDep) -> Token:
    check_origin(request)
    result = session_service.rotate(session, request.cookies.get(COOKIE_NAME, ""))
    if result is None:
        raise HTTPException(status_code=401, detail="Invalid refresh token")
    row, token = result
    user = session.get(User, row.user_id)
    if user is None or not user.is_active:
        raise HTTPException(status_code=401, detail="Inactive session")
    set_refresh_cookie(response, token)
    return session_token(row)


@router.post("/login/logout", response_model=Message)
def logout(request: Request, response: Response, session: SessionDep) -> Message:
    check_origin(request)

    row = session.exec(
        select(AuthSession).where(
            AuthSession.token_hash
            == session_service.digest(request.cookies.get(COOKIE_NAME, ""))
        )
    ).first()
    if row:
        row.revoked = True
        session.add(row)
        session.commit()
    response.delete_cookie(COOKIE_NAME, path=COOKIE_PATH)
    return Message(message="Logged out")
