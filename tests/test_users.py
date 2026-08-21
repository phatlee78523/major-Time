from app.database import SessionLocal
from app.models import Transcript, User, UserRole
from tests.conftest import (
    ADMIN_EMAIL,
    ADMIN_PASSWORD,
    USER_EMAIL,
    USER_PASSWORD,
    auth_header,
    login,
)


def test_normal_user_cannot_reach_admin_routes(client, user_token):
    assert client.get("/api/users", headers=auth_header(user_token)).status_code == 403
    assert client.post(
        "/api/users",
        json={"email": "x@y.com", "password": "MatKhau123"},
        headers=auth_header(user_token),
    ).status_code == 403


def test_admin_lists_users_with_pagination(client, admin_token, user_id):
    resp = client.get("/api/users", headers=auth_header(admin_token))
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 2
    assert len(body["items"]) == 2

    page = client.get("/api/users?limit=1&offset=0", headers=auth_header(admin_token))
    assert page.json()["total"] == 2
    assert len(page.json()["items"]) == 1


def test_admin_search_and_filter_users(client, admin_token, user_id):
    by_email = client.get(
        f"/api/users?q={USER_EMAIL.split('@')[0]}", headers=auth_header(admin_token)
    )
    assert by_email.json()["total"] == 1
    assert by_email.json()["items"][0]["email"] == USER_EMAIL

    by_role = client.get("/api/users?role=admin", headers=auth_header(admin_token))
    assert by_role.json()["total"] == 1
    assert by_role.json()["items"][0]["email"] == ADMIN_EMAIL


def test_admin_creates_user_with_explicit_role(client, admin_token):
    resp = client.post(
        "/api/users",
        json={"email": "moiadmin@example.com", "password": "MatKhau123", "role": "admin"},
        headers=auth_header(admin_token),
    )
    assert resp.status_code == 201, resp.text
    assert resp.json()["role"] == "admin"


def test_admin_locking_user_kills_their_live_token(client, admin_token, user_id):
    user_tokens = login(client, USER_EMAIL, USER_PASSWORD)
    access = user_tokens["access_token"]
    assert client.get("/api/auth/me", headers=auth_header(access)).status_code == 200

    resp = client.patch(
        f"/api/users/{user_id}",
        json={"is_active": False},
        headers=auth_header(admin_token),
    )
    assert resp.status_code == 200
    assert resp.json()["is_active"] is False

    # Token dang cam het hieu luc, va khong dang nhap lai duoc.
    assert client.get("/api/auth/me", headers=auth_header(access)).status_code == 401
    assert client.post(
        "/api/auth/login", data={"username": USER_EMAIL, "password": USER_PASSWORD}
    ).status_code == 403


def test_admin_promotes_user_to_admin(client, admin_token, user_id):
    resp = client.patch(
        f"/api/users/{user_id}", json={"role": "admin"}, headers=auth_header(admin_token)
    )
    assert resp.status_code == 200
    assert resp.json()["role"] == "admin"

    promoted = login(client, USER_EMAIL, USER_PASSWORD)["access_token"]
    assert client.get("/api/users", headers=auth_header(promoted)).status_code == 200


def test_admin_cannot_demote_or_lock_or_delete_self(client, admin_token, admin_id):
    assert client.patch(
        f"/api/users/{admin_id}", json={"role": "user"}, headers=auth_header(admin_token)
    ).status_code == 400
    assert client.patch(
        f"/api/users/{admin_id}", json={"is_active": False}, headers=auth_header(admin_token)
    ).status_code == 400
    assert client.delete(
        f"/api/users/{admin_id}", headers=auth_header(admin_token)
    ).status_code == 400


def test_last_active_admin_cannot_be_demoted_by_another_admin(client, admin_token, admin_id):
    # Tao admin thu hai va dang nhap bang tai khoan do.
    client.post(
        "/api/users",
        json={"email": "admin2@example.com", "password": "MatKhau123", "role": "admin"},
        headers=auth_header(admin_token),
    )
    second = login(client, "admin2@example.com", "MatKhau123")["access_token"]

    # Con 2 admin -> go quyen admin dau tien duoc.
    assert client.patch(
        f"/api/users/{admin_id}", json={"role": "user"}, headers=auth_header(second)
    ).status_code == 200

    # Gio chi con admin2, va admin2 khong the tu go quyen chinh minh.
    me = client.get("/api/auth/me", headers=auth_header(second)).json()
    assert client.patch(
        f"/api/users/{me['id']}", json={"role": "user"}, headers=auth_header(second)
    ).status_code == 400


def test_admin_reset_password_forces_relogin(client, admin_token, user_id):
    old_access = login(client, USER_EMAIL, USER_PASSWORD)["access_token"]

    resp = client.post(
        f"/api/users/{user_id}/reset-password?new_password=MatKhauReset9",
        headers=auth_header(admin_token),
    )
    assert resp.status_code == 200

    assert client.get("/api/auth/me", headers=auth_header(old_access)).status_code == 401
    assert login(client, USER_EMAIL, "MatKhauReset9")["access_token"]


def test_deleting_user_removes_their_transcripts(client, admin_token, user_id):
    with SessionLocal() as db:
        db.add(Transcript(user_id=user_id, filename="a.mp3", text="xin chao"))
        db.commit()

    resp = client.delete(f"/api/users/{user_id}", headers=auth_header(admin_token))
    assert resp.status_code == 204

    with SessionLocal() as db:
        assert db.get(User, user_id) is None
        assert db.query(Transcript).filter_by(user_id=user_id).count() == 0


def test_get_missing_user_is_404(client, admin_token):
    assert client.get("/api/users/999999", headers=auth_header(admin_token)).status_code == 404


def test_listing_survives_a_row_whose_email_predates_validation(client, admin_token):
    """Hang ghi thang vao DB (script cu, import du lieu, sua tay) khong duoc lam sap
    endpoint danh sach - UserRead khong validate lai email."""
    from app.core.security import hash_password

    with SessionLocal() as db:
        db.add(
            User(
                email="legacy@local",  # domain khong co dau cham
                hashed_password=hash_password("MatKhau123"),
                role=UserRole.USER,
            )
        )
        db.commit()

    resp = client.get("/api/users", headers=auth_header(admin_token))
    assert resp.status_code == 200, resp.text
    assert "legacy@local" in [u["email"] for u in resp.json()["items"]]
