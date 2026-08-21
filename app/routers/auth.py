from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError

from app.config import get_settings
from app.core.deps import CurrentUser, DbSession
from app.core.security import (
    InvalidTokenError,
    create_access_token,
    create_refresh_token,
    decode_token,
    hash_password,
    verify_password,
)
from app.models.user import User, UserRole
from app.schemas.token import RefreshRequest, TokenPair
from app.schemas.user import PasswordChange, UserCreate, UserRead, UserUpdateMe

router = APIRouter(prefix="/api/auth", tags=["auth"])
settings = get_settings()

# Hash cua mot mat khau khong ai dung. Khi email khong ton tai van chay bcrypt mot
# lan de thoi gian phan hoi khong to ra email nao co trong he thong.
_DUMMY_HASH = hash_password("dummy-password-for-timing")


def _token_pair(user: User) -> TokenPair:
    kwargs = {
        "subject": user.id,
        "role": user.role.value,
        "token_version": user.token_version,
    }
    return TokenPair(
        access_token=create_access_token(**kwargs),
        refresh_token=create_refresh_token(**kwargs),
    )


def _normalize_email(email: str) -> str:
    return email.strip().lower()


@router.post("/register", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def register(payload: UserCreate, db: DbSession) -> User:
    if not settings.allow_public_registration:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Dang ky cong khai dang tat. Lien he admin de duoc cap tai khoan.",
        )

    email = _normalize_email(payload.email)
    if db.scalar(select(User).where(func.lower(User.email) == email)) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Email nay da duoc dang ky."
        )

    user = User(
        email=email,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        role=UserRole.USER,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        # Hai request dang ky cung email cung luc: unique index bat o day.
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Email nay da duoc dang ky."
        ) from None
    db.refresh(user)
    return user


@router.post("/login", response_model=TokenPair)
def login(
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()], db: DbSession
) -> TokenPair:
    email = _normalize_email(form_data.username)
    user = db.scalar(select(User).where(func.lower(User.email) == email))

    if user is None:
        verify_password(form_data.password, _DUMMY_HASH)
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email hoac mat khau khong dung.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not verify_password(form_data.password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Email hoac mat khau khong dung.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Tai khoan da bi khoa."
        )

    return _token_pair(user)


@router.post("/refresh", response_model=TokenPair)
def refresh(payload: RefreshRequest, db: DbSession) -> TokenPair:
    try:
        data = decode_token(payload.refresh_token, expected_type="refresh")
    except InvalidTokenError:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token khong hop le hoac da het han.",
        ) from None

    user = db.get(User, int(data["sub"]))
    if user is None or data.get("tv") != user.token_version:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Refresh token khong hop le hoac da het han.",
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN, detail="Tai khoan da bi khoa."
        )

    return _token_pair(user)


@router.get("/me", response_model=UserRead)
def read_me(current_user: CurrentUser) -> User:
    return current_user


@router.patch("/me", response_model=UserRead)
def update_me(payload: UserUpdateMe, current_user: CurrentUser, db: DbSession) -> User:
    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        setattr(current_user, field, value)
    db.add(current_user)
    db.commit()
    db.refresh(current_user)
    return current_user


@router.post("/change-password", response_model=TokenPair)
def change_password(
    payload: PasswordChange, current_user: CurrentUser, db: DbSession
) -> TokenPair:
    if not verify_password(payload.current_password, current_user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Mat khau hien tai khong dung."
        )
    if payload.new_password == payload.current_password:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Mat khau moi phai khac mat khau hien tai.",
        )

    current_user.hashed_password = hash_password(payload.new_password)
    # Vo hieu hoa moi token da phat truoc do (ke ca tren thiet bi khac).
    current_user.token_version += 1
    db.add(current_user)
    db.commit()
    db.refresh(current_user)

    # Tra token moi de chinh phien dang doi mat khau khong bi dang xuat.
    return _token_pair(current_user)
