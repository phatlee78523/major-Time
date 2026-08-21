"""Bam mat khau (bcrypt) va phat/giai ma JWT."""

from datetime import datetime, timedelta, timezone
from typing import Any, Literal

import bcrypt
import jwt

from app.config import get_settings

settings = get_settings()

# bcrypt chi doc 72 byte dau cua mat khau va am tham cat phan con lai, nghia la
# hai mat khau dai khac nhau co the trung hash. Chan thang tu tang schema.
BCRYPT_MAX_BYTES = 72

TokenType = Literal["access", "refresh"]


class InvalidTokenError(Exception):
    """Token sai chu ky, het han, hoac khong dung loai mong doi."""


def password_too_long(password: str) -> bool:
    return len(password.encode("utf-8")) > BCRYPT_MAX_BYTES


def hash_password(password: str) -> str:
    if password_too_long(password):
        raise ValueError(f"Mat khau vuot qua {BCRYPT_MAX_BYTES} byte.")
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(password: str, hashed_password: str) -> bool:
    if password_too_long(password):
        return False
    try:
        return bcrypt.checkpw(password.encode("utf-8"), hashed_password.encode("utf-8"))
    except ValueError:
        # Hash trong DB bi hong / sai dinh dang.
        return False


def _create_token(
    *, subject: int, role: str, token_version: int, token_type: TokenType, expires: timedelta
) -> str:
    now = datetime.now(timezone.utc)
    payload: dict[str, Any] = {
        "sub": str(subject),
        "role": role,
        "tv": token_version,
        "type": token_type,
        "iat": now,
        "exp": now + expires,
    }
    return jwt.encode(payload, settings.jwt_secret, algorithm=settings.jwt_algorithm)


def create_access_token(*, subject: int, role: str, token_version: int) -> str:
    return _create_token(
        subject=subject,
        role=role,
        token_version=token_version,
        token_type="access",
        expires=timedelta(minutes=settings.access_token_expire_minutes),
    )


def create_refresh_token(*, subject: int, role: str, token_version: int) -> str:
    return _create_token(
        subject=subject,
        role=role,
        token_version=token_version,
        token_type="refresh",
        expires=timedelta(days=settings.refresh_token_expire_days),
    )


def decode_token(token: str, *, expected_type: TokenType) -> dict[str, Any]:
    try:
        payload = jwt.decode(
            token, settings.jwt_secret, algorithms=[settings.jwt_algorithm]
        )
    except jwt.PyJWTError as exc:
        raise InvalidTokenError(str(exc)) from exc

    if payload.get("type") != expected_type:
        raise InvalidTokenError(
            f"Can token loai {expected_type!r}, nhan duoc {payload.get('type')!r}."
        )
    if not str(payload.get("sub", "")).isdigit():
        raise InvalidTokenError("Truong 'sub' khong hop le.")
    return payload
