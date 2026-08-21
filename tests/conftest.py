import os
import tempfile

# Phai set truoc khi import app: config/engine duoc tao ngay luc import module.
_TMP_DIR = tempfile.mkdtemp(prefix="whisper-stt-tests-")
os.environ["JWT_SECRET"] = "test-secret-khong-dung-cho-production"
os.environ["DATABASE_URL"] = f"sqlite:///{_TMP_DIR}/test.db"
os.environ["ACCESS_TOKEN_EXPIRE_MINUTES"] = "30"
os.environ["ALLOW_PUBLIC_REGISTRATION"] = "true"
os.environ["CORS_ORIGINS"] = "*"
os.environ["UPLOAD_DIR"] = f"{_TMP_DIR}/uploads"
os.environ["MAX_UPLOAD_MB"] = "1"
os.environ["WHISPER_BACKEND"] = "none"
os.environ["SERVE_FRONTEND"] = "false"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.core.security import hash_password  # noqa: E402
from app.database import Base, SessionLocal, engine  # noqa: E402
from app.main import app  # noqa: E402
from app.models import User, UserRole  # noqa: E402

ADMIN_EMAIL = "admin@example.com"
ADMIN_PASSWORD = "AdminPass123"
USER_EMAIL = "user@example.com"
USER_PASSWORD = "UserPass123"


@pytest.fixture(autouse=True)
def fresh_db():
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)
    yield
    Base.metadata.drop_all(bind=engine)


@pytest.fixture
def client():
    with TestClient(app) as c:
        yield c


def _make_user(email: str, password: str, role: UserRole) -> int:
    with SessionLocal() as db:
        user = User(
            email=email,
            full_name=email.split("@")[0],
            hashed_password=hash_password(password),
            role=role,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        return user.id


@pytest.fixture
def admin_id() -> int:
    return _make_user(ADMIN_EMAIL, ADMIN_PASSWORD, UserRole.ADMIN)


@pytest.fixture
def user_id() -> int:
    return _make_user(USER_EMAIL, USER_PASSWORD, UserRole.USER)


def login(client: TestClient, email: str, password: str) -> dict:
    resp = client.post(
        "/api/auth/login", data={"username": email, "password": password}
    )
    assert resp.status_code == 200, resp.text
    return resp.json()


def auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture
def admin_token(client, admin_id) -> str:
    return login(client, ADMIN_EMAIL, ADMIN_PASSWORD)["access_token"]


@pytest.fixture
def user_token(client, user_id) -> str:
    return login(client, USER_EMAIL, USER_PASSWORD)["access_token"]
