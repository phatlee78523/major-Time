"""Dependency dung chung cho cac router: lay user tu token, chan quyen."""

from typing import Annotated

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.core.security import InvalidTokenError, decode_token
from app.database import get_db
from app.models.user import User, UserRole

oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/api/auth/login")

DbSession = Annotated[Session, Depends(get_db)]

_CREDENTIALS_ERROR = HTTPException(
    status_code=status.HTTP_401_UNAUTHORIZED,
    detail="Thong tin dang nhap khong hop le hoac da het han.",
    headers={"WWW-Authenticate": "Bearer"},
)


def get_current_user(
    db: DbSession, token: Annotated[str, Depends(oauth2_scheme)]
) -> User:
    try:
        payload = decode_token(token, expected_type="access")
    except InvalidTokenError:
        raise _CREDENTIALS_ERROR from None

    user = db.get(User, int(payload["sub"]))
    if user is None:
        raise _CREDENTIALS_ERROR

    # Doi mat khau hoac bi admin khoa -> token_version tang -> token cu het gia tri.
    if payload.get("tv") != user.token_version:
        raise _CREDENTIALS_ERROR

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Tai khoan da bi khoa."
        )
    return user


CurrentUser = Annotated[User, Depends(get_current_user)]


def require_admin(current_user: CurrentUser) -> User:
    if current_user.role is not UserRole.ADMIN:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Chuc nang nay chi danh cho admin.",
        )
    return current_user


AdminUser = Annotated[User, Depends(require_admin)]
