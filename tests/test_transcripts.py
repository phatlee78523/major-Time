from app.database import SessionLocal
from app.models import Transcript
from tests.conftest import auth_header


def _seed(user_id: int, filename: str, text: str = "", status: str = "done") -> int:
    with SessionLocal() as db:
        row = Transcript(user_id=user_id, filename=filename, text=text, status=status)
        db.add(row)
        db.commit()
        db.refresh(row)
        return row.id


def test_create_transcript_belongs_to_caller(client, user_token, user_id):
    resp = client.post(
        "/api/transcripts",
        json={
            "filename": "ghi-am-1.mp3",
            "language": "vi",
            "duration_seconds": 12.5,
            "model_name": "small",
            "text": "xin chao moi nguoi",
        },
        headers=auth_header(user_token),
    )
    assert resp.status_code == 201, resp.text
    body = resp.json()
    assert body["user_id"] == user_id
    assert body["status"] == "done"
    assert body["model_name"] == "small"


def test_user_only_sees_their_own_history(client, user_token, user_id, admin_id):
    _seed(user_id, "cua-toi.mp3")
    _seed(admin_id, "cua-admin.mp3")

    resp = client.get("/api/transcripts", headers=auth_header(user_token))
    assert resp.status_code == 200
    body = resp.json()
    assert body["total"] == 1
    assert body["items"][0]["filename"] == "cua-toi.mp3"


def test_admin_sees_everything_and_can_filter_by_user(
    client, admin_token, admin_id, user_id
):
    _seed(user_id, "cua-user.mp3")
    _seed(admin_id, "cua-admin.mp3")

    all_rows = client.get("/api/transcripts", headers=auth_header(admin_token))
    assert all_rows.json()["total"] == 2

    filtered = client.get(
        f"/api/transcripts?user_id={user_id}", headers=auth_header(admin_token)
    )
    assert filtered.json()["total"] == 1
    assert filtered.json()["items"][0]["filename"] == "cua-user.mp3"


def test_user_cannot_request_another_users_history(client, user_token, admin_id):
    resp = client.get(
        f"/api/transcripts?user_id={admin_id}", headers=auth_header(user_token)
    )
    assert resp.status_code == 403


def test_other_users_transcript_reads_as_404(client, user_token, admin_id):
    other = _seed(admin_id, "bi-mat.mp3")
    assert client.get(
        f"/api/transcripts/{other}", headers=auth_header(user_token)
    ).status_code == 404
    assert client.delete(
        f"/api/transcripts/{other}", headers=auth_header(user_token)
    ).status_code == 404
    assert client.patch(
        f"/api/transcripts/{other}", json={"text": "sua trom"}, headers=auth_header(user_token)
    ).status_code == 404


def test_admin_can_open_any_transcript(client, admin_token, user_id):
    row = _seed(user_id, "cua-user.mp3")
    assert client.get(
        f"/api/transcripts/{row}", headers=auth_header(admin_token)
    ).status_code == 200


def test_search_matches_filename_and_content(client, user_token, user_id):
    _seed(user_id, "hop-thang-8.mp3", text="bao cao doanh thu")
    _seed(user_id, "phong-van.mp3", text="cau hoi ky thuat")

    by_name = client.get("/api/transcripts?q=hop-thang", headers=auth_header(user_token))
    assert by_name.json()["total"] == 1
    assert by_name.json()["items"][0]["filename"] == "hop-thang-8.mp3"

    by_text = client.get("/api/transcripts?q=ky thuat", headers=auth_header(user_token))
    assert by_text.json()["total"] == 1
    assert by_text.json()["items"][0]["filename"] == "phong-van.mp3"


def test_filter_by_status(client, user_token, user_id):
    _seed(user_id, "ok.mp3", status="done")
    _seed(user_id, "loi.mp3", status="failed")

    resp = client.get("/api/transcripts?status=failed", headers=auth_header(user_token))
    assert resp.json()["total"] == 1
    assert resp.json()["items"][0]["filename"] == "loi.mp3"


def test_update_and_delete_own_transcript(client, user_token, user_id):
    row = _seed(user_id, "ban-nhap.mp3", text="ban dau", status="processing")

    patched = client.patch(
        f"/api/transcripts/{row}",
        json={"text": "ban da sua", "status": "done"},
        headers=auth_header(user_token),
    )
    assert patched.status_code == 200
    assert patched.json()["text"] == "ban da sua"
    assert patched.json()["status"] == "done"

    assert client.delete(
        f"/api/transcripts/{row}", headers=auth_header(user_token)
    ).status_code == 204
    assert client.get(
        f"/api/transcripts/{row}", headers=auth_header(user_token)
    ).status_code == 404


def test_history_requires_authentication(client):
    assert client.get("/api/transcripts").status_code == 401
    assert client.post("/api/transcripts", json={"filename": "a.mp3"}).status_code == 401


def test_pagination_is_newest_first(client, user_token, user_id):
    for i in range(5):
        _seed(user_id, f"file-{i}.mp3")

    page = client.get("/api/transcripts?limit=2&offset=0", headers=auth_header(user_token))
    body = page.json()
    assert body["total"] == 5
    assert len(body["items"]) == 2
    assert body["items"][0]["filename"] == "file-4.mp3"
