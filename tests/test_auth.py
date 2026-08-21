from tests.conftest import (
    USER_EMAIL,
    USER_PASSWORD,
    auth_header,
    login,
)


def test_register_then_login_and_read_me(client):
    resp = client.post(
        "/api/auth/register",
        json={"email": "Moi@Example.com", "password": "MatKhau123", "full_name": "Nguoi Moi"},
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    # Email duoc chuan hoa ve chu thuong.
    assert body["email"] == "moi@example.com"
    assert body["role"] == "user"
    assert body["is_active"] is True
    assert "hashed_password" not in body

    tokens = login(client, "moi@example.com", "MatKhau123")
    me = client.get("/api/auth/me", headers=auth_header(tokens["access_token"]))
    assert me.status_code == 200
    assert me.json()["email"] == "moi@example.com"


def test_login_is_case_insensitive_on_email(client, user_id):
    tokens = login(client, USER_EMAIL.upper(), USER_PASSWORD)
    assert tokens["access_token"]


def test_register_duplicate_email_conflicts(client, user_id):
    resp = client.post(
        "/api/auth/register", json={"email": USER_EMAIL, "password": "KhacHoanToan1"}
    )
    assert resp.status_code == 409


def test_register_rejects_short_password(client):
    resp = client.post("/api/auth/register", json={"email": "a@b.com", "password": "short"})
    assert resp.status_code == 422


def test_login_wrong_password_is_401(client, user_id):
    resp = client.post(
        "/api/auth/login", data={"username": USER_EMAIL, "password": "SaiRoiNhe123"}
    )
    assert resp.status_code == 401


def test_unknown_email_and_wrong_password_share_the_same_message(client, user_id):
    unknown = client.post(
        "/api/auth/login", data={"username": "khongco@example.com", "password": "Whatever123"}
    )
    wrong = client.post(
        "/api/auth/login", data={"username": USER_EMAIL, "password": "Whatever123"}
    )
    assert unknown.status_code == wrong.status_code == 401
    assert unknown.json()["detail"] == wrong.json()["detail"]


def test_me_requires_token(client):
    assert client.get("/api/auth/me").status_code == 401


def test_refresh_returns_new_access_token(client, user_id):
    tokens = login(client, USER_EMAIL, USER_PASSWORD)
    resp = client.post(
        "/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
    )
    assert resp.status_code == 200
    assert client.get(
        "/api/auth/me", headers=auth_header(resp.json()["access_token"])
    ).status_code == 200


def test_access_token_is_rejected_by_refresh_endpoint(client, user_id):
    tokens = login(client, USER_EMAIL, USER_PASSWORD)
    resp = client.post(
        "/api/auth/refresh", json={"refresh_token": tokens["access_token"]}
    )
    assert resp.status_code == 401


def test_refresh_token_is_rejected_as_bearer(client, user_id):
    tokens = login(client, USER_EMAIL, USER_PASSWORD)
    resp = client.get("/api/auth/me", headers=auth_header(tokens["refresh_token"]))
    assert resp.status_code == 401


def test_change_password_invalidates_old_tokens(client, user_id):
    tokens = login(client, USER_EMAIL, USER_PASSWORD)
    old_access = tokens["access_token"]

    resp = client.post(
        "/api/auth/change-password",
        json={"current_password": USER_PASSWORD, "new_password": "MatKhauMoi456"},
        headers=auth_header(old_access),
    )
    assert resp.status_code == 200, resp.text
    new_access = resp.json()["access_token"]

    # Token cu chet, token vua tra ve dung duoc ngay.
    assert client.get("/api/auth/me", headers=auth_header(old_access)).status_code == 401
    assert client.get("/api/auth/me", headers=auth_header(new_access)).status_code == 200

    # Refresh token cu cung khong con hieu luc.
    assert client.post(
        "/api/auth/refresh", json={"refresh_token": tokens["refresh_token"]}
    ).status_code == 401

    # Mat khau cu khong dang nhap duoc nua, mat khau moi thi duoc.
    assert client.post(
        "/api/auth/login", data={"username": USER_EMAIL, "password": USER_PASSWORD}
    ).status_code == 401
    assert login(client, USER_EMAIL, "MatKhauMoi456")["access_token"]


def test_change_password_rejects_wrong_current_password(client, user_token):
    resp = client.post(
        "/api/auth/change-password",
        json={"current_password": "SaiBet123", "new_password": "MatKhauMoi456"},
        headers=auth_header(user_token),
    )
    assert resp.status_code == 400


def test_change_password_rejects_reusing_the_same_password(client, user_token):
    resp = client.post(
        "/api/auth/change-password",
        json={"current_password": USER_PASSWORD, "new_password": USER_PASSWORD},
        headers=auth_header(user_token),
    )
    assert resp.status_code == 400


def test_update_me_changes_only_full_name(client, user_token):
    resp = client.patch(
        "/api/auth/me", json={"full_name": "Ten Moi"}, headers=auth_header(user_token)
    )
    assert resp.status_code == 200
    assert resp.json()["full_name"] == "Ten Moi"
    assert resp.json()["role"] == "user"


def test_garbage_token_is_rejected(client):
    assert client.get("/api/auth/me", headers=auth_header("khong-phai-jwt")).status_code == 401
