"""Tao tai khoan admin dau tien.

    python -m app.seed_admin --email admin@example.com --password 'MatKhauManh123'

Neu email da ton tai, script nang tai khoan do len admin va mo khoa lai.
"""

import argparse
import sys

from pydantic import EmailStr, TypeAdapter, ValidationError
from sqlalchemy import func, select

from app.core.security import BCRYPT_MAX_BYTES, hash_password
from app.database import Base, SessionLocal, engine
from app.models import Transcript, User, UserRole  # noqa: F401 - dang ky bang


def main() -> int:
    parser = argparse.ArgumentParser(description="Tao admin dau tien.")
    parser.add_argument("--email", required=True)
    parser.add_argument("--password", required=True)
    parser.add_argument("--full-name", default=None)
    args = parser.parse_args()

    if len(args.password) < 8:
        print("Loi: mat khau phai tu 8 ky tu tro len.", file=sys.stderr)
        return 1
    if len(args.password.encode("utf-8")) > BCRYPT_MAX_BYTES:
        print(f"Loi: mat khau vuot qua {BCRYPT_MAX_BYTES} byte.", file=sys.stderr)
        return 1

    # Cung luat voi /api/auth/register, de script khong tao duoc hang ma API
    # tu choi hien thi (vd 'admin@local' - domain khong co dau cham).
    try:
        email = TypeAdapter(EmailStr).validate_python(args.email.strip()).lower()
    except ValidationError:
        print(
            f"Loi: {args.email!r} khong phai email hop le. Dung dang ten@domain.com.",
            file=sys.stderr,
        )
        return 1

    Base.metadata.create_all(bind=engine)

    with SessionLocal() as db:
        user = db.scalar(select(User).where(func.lower(User.email) == email))
        if user is None:
            user = User(
                email=email,
                full_name=args.full_name,
                hashed_password=hash_password(args.password),
                role=UserRole.ADMIN,
            )
            db.add(user)
            action = "Da tao admin"
        else:
            user.hashed_password = hash_password(args.password)
            user.role = UserRole.ADMIN
            user.is_active = True
            user.token_version += 1
            action = "Da cap nhat tai khoan thanh admin"
        db.commit()
        db.refresh(user)

    print(f"{action}: {user.email} (id={user.id})")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
