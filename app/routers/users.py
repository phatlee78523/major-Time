"""Quan ly tai khoan - toan bo router nay chi admin moi goi duoc."""

from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.exc import IntegrityError

from app.core.deps import AdminUser, DbSession
from app.core.security import hash_password
from app.models.user import User, UserRole
from app.schemas.common import Page
from app.schemas.user import UserAdminCreate, UserAdminUpdate, UserRead

router = APIRouter(prefix="/api/users", tags=["users (admin)"])


def _count_other_active_admins(db: DbSession, user_id: int) -> int:
    return db.scalar(
        select(func.count())
        .select_from(User)
        .where(User.role == UserRole.ADMIN, User.is_active.is_(True), User.id != user_id)
    )


def _get_user_or_404(db: DbSession, user_id: int) -> User:
    user = db.get(User, user_id)
    if user is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Khong tim thay tai khoan."
        )
    return user


@router.get("", response_model=Page[UserRead])
def list_users(
    admin: AdminUser,
    db: DbSession,
    q: Annotated[str | None, Query(description="Tim theo email hoac ho ten")] = None,
    role: Annotated[UserRole | None, Query()] = None,
    is_active: Annotated[bool | None, Query()] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[UserRead]:
    filters = []
    if q:
        pattern = f"%{q.strip().lower()}%"
        filters.append(
            or_(
                func.lower(User.email).like(pattern),
                func.lower(func.coalesce(User.full_name, "")).like(pattern),
            )
        )
    if role is not None:
        filters.append(User.role == role)
    if is_active is not None:
        filters.append(User.is_active.is_(is_active))

    total = db.scalar(select(func.count()).select_from(User).where(*filters))
    rows = db.scalars(
        select(User)
        .where(*filters)
        .order_by(User.created_at.desc(), User.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()

    return Page[UserRead](
        items=[UserRead.model_validate(u) for u in rows],
        total=total or 0,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=UserRead, status_code=status.HTTP_201_CREATED)
def create_user(payload: UserAdminCreate, admin: AdminUser, db: DbSession) -> User:
    email = payload.email.strip().lower()
    if db.scalar(select(User).where(func.lower(User.email) == email)) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Email nay da duoc dang ky."
        )

    user = User(
        email=email,
        full_name=payload.full_name,
        hashed_password=hash_password(payload.password),
        role=payload.role,
    )
    db.add(user)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT, detail="Email nay da duoc dang ky."
        ) from None
    db.refresh(user)
    return user


@router.get("/{user_id}", response_model=UserRead)
def get_user(user_id: int, admin: AdminUser, db: DbSession) -> User:
    return _get_user_or_404(db, user_id)


@router.patch("/{user_id}", response_model=UserRead)
def update_user(
    user_id: int, payload: UserAdminUpdate, admin: AdminUser, db: DbSession
) -> User:
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Khong the tu doi quyen hoac tu khoa tai khoan cua chinh minh.",
        )

    user = _get_user_or_404(db, user_id)
    data = payload.model_dump(exclude_unset=True)

    # Chan viec go mat admin cuoi cung con hoat dong.
    loses_admin = data.get("role") is not None and data["role"] is not UserRole.ADMIN
    gets_locked = data.get("is_active") is False
    if (loses_admin or gets_locked) and user.role is UserRole.ADMIN and user.is_active:
        if _count_other_active_admins(db, user.id) == 0:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Day la admin dang hoat dong cuoi cung, khong the go quyen hoac khoa.",
            )

    for field, value in data.items():
        setattr(user, field, value)

    # Bi khoa hoac bi doi quyen thi token dang cam phai het hieu luc ngay.
    if data:
        user.token_version += 1

    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.post("/{user_id}/reset-password", response_model=UserRead)
def reset_password(
    user_id: int,
    admin: AdminUser,
    db: DbSession,
    new_password: Annotated[str, Query(min_length=8, max_length=72)],
) -> User:
    user = _get_user_or_404(db, user_id)
    user.hashed_password = hash_password(new_password)
    user.token_version += 1
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@router.delete("/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_user(user_id: int, admin: AdminUser, db: DbSession) -> None:
    if user_id == admin.id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Khong the tu xoa tai khoan cua chinh minh.",
        )

    user = _get_user_or_404(db, user_id)
    if (
        user.role is UserRole.ADMIN
        and user.is_active
        and _count_other_active_admins(db, user.id) == 0
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Day la admin dang hoat dong cuoi cung, khong the xoa.",
        )

    # Transcript cua user bi xoa theo (cascade khai bao o quan he User.transcripts).
    db.delete(user)
    db.commit()
