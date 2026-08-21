from datetime import datetime

from pydantic import BaseModel, ConfigDict, EmailStr, Field

from app.core.security import BCRYPT_MAX_BYTES
from app.models.user import UserRole

# bcrypt cat mat khau o 72 byte, nen chan o tang schema thay vi de no am tham xay ra.
PasswordStr = Field(min_length=8, max_length=BCRYPT_MAX_BYTES)


class UserCreate(BaseModel):
    email: EmailStr
    password: str = PasswordStr
    full_name: str | None = Field(default=None, max_length=255)


class UserRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    # `str` chu khong phai `EmailStr`: schema tra ve khong nen validate lai du lieu
    # da nam trong DB. Mot hang ghi qua duong khac (script seed, import, sua tay)
    # ma khong dat chuan email se lam ca endpoint danh sach sap 500.
    # Viec chan email sai thuoc ve schema dau vao (UserCreate).
    email: str
    full_name: str | None
    role: UserRole
    is_active: bool
    created_at: datetime


class UserUpdateMe(BaseModel):
    full_name: str | None = Field(default=None, max_length=255)


class UserAdminUpdate(BaseModel):
    """Cac truong chi admin duoc doi."""

    role: UserRole | None = None
    is_active: bool | None = None


class UserAdminCreate(UserCreate):
    role: UserRole = UserRole.USER


class PasswordChange(BaseModel):
    current_password: str
    new_password: str = PasswordStr
