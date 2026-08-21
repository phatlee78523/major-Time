import time
from pathlib import Path

import pytest

from app.database import SessionLocal
from app.models import Transcript
from app.services import jobs, transcription
from app.services.transcription import TranscriptionResult
from tests.conftest import auth_header


class FakeEngine:
    """Thay cho Whisper that - test khong duoc phu thuoc vao model 1 GB."""

    name = "fake"

    def __init__(self, text="xin chao day la ban ghi thu", fail=False):
        self.text = text
        self.fail = fail
        self.calls = []

    def transcribe(self, audio_path, language=None):
        self.calls.append((audio_path, language))
        if self.fail:
            raise RuntimeError("model no tung")
        return TranscriptionResult(text=self.text, language=language or "vi", duration_seconds=3.5)


@pytest.fixture
def engine(monkeypatch):
    fake = FakeEngine()
    monkeypatch.setattr(transcription, "_engine", fake)
    monkeypatch.setattr(
        "app.routers.transcribe.engine_status",
        lambda: {"available": True, "loaded": True, "backend": "fake",
                 "model": "fake", "detail": "San sang."},
    )
    yield fake
    transcription.reset_engine()


@pytest.fixture
def sync_jobs(monkeypatch):
    """Chay job ngay tai cho de test khong phai cho thread."""
    monkeypatch.setattr(jobs, "submit", jobs.run_transcription)


def upload(client, token, *, name="ghi-am.mp3", data=b"\x00" * 2048, language=None):
    files = {"file": (name, data, "audio/mpeg")}
    return client.post(
        "/api/transcribe",
        files=files,
        data={"language": language} if language else None,
        headers=auth_header(token),
    )


def test_status_reports_unavailable_when_backend_is_off(client, user_token):
    resp = client.get("/api/transcribe/status", headers=auth_header(user_token))
    assert resp.status_code == 200
    assert resp.json()["available"] is False


def test_upload_requires_authentication(client):
    resp = client.post("/api/transcribe", files={"file": ("a.mp3", b"x", "audio/mpeg")})
    assert resp.status_code == 401


def test_upload_rejected_when_engine_unavailable(client, user_token):
    resp = upload(client, user_token)
    assert resp.status_code == 503
    assert "cai" in resp.json()["detail"].lower() or "tat" in resp.json()["detail"].lower()


def test_unsupported_extension_is_rejected_before_reading_body(client, user_token, engine):
    resp = upload(client, user_token, name="virus.exe")
    assert resp.status_code == 415


def test_file_over_the_limit_is_rejected(client, user_token, engine):
    # Gioi han test dat 1 MB trong conftest.
    resp = upload(client, user_token, data=b"\x00" * (1024 * 1024 + 10))
    assert resp.status_code == 413


def test_empty_file_is_rejected(client, user_token, engine):
    resp = upload(client, user_token, data=b"")
    assert resp.status_code == 400


def test_upload_creates_transcript_and_fills_it_in(client, user_token, user_id, engine, sync_jobs):
    resp = upload(client, user_token, language="vi")
    assert resp.status_code == 202, resp.text
    body = resp.json()
    assert body["user_id"] == user_id
    assert body["filename"] == "ghi-am.mp3"

    done = client.get(f"/api/transcripts/{body['id']}", headers=auth_header(user_token)).json()
    assert done["status"] == "done"
    assert done["text"] == "xin chao day la ban ghi thu"
    assert done["language"] == "vi"
    assert done["duration_seconds"] == 3.5
    assert done["has_audio"] is True
    # Duong dan tren dia khong duoc lot ra API.
    assert "audio_path" not in done

    assert engine.calls and engine.calls[0][1] == "vi"


def test_filename_is_sanitised(client, user_token, engine, sync_jobs):
    resp = upload(client, user_token, name="../../etc/passwd.mp3")
    assert resp.status_code == 202
    assert "/" not in resp.json()["filename"]


def test_engine_failure_marks_transcript_failed(client, user_token, engine, sync_jobs):
    engine.fail = True
    created = upload(client, user_token).json()

    row = client.get(f"/api/transcripts/{created['id']}", headers=auth_header(user_token)).json()
    assert row["status"] == "failed"
    assert "no tung" in row["error_message"]


def test_background_executor_finishes_the_job(client, user_token, engine):
    """Duong chay that: job di qua ThreadPoolExecutor chu khong goi truc tiep."""
    created = upload(client, user_token).json()

    deadline = time.time() + 10
    while time.time() < deadline:
        row = client.get(
            f"/api/transcripts/{created['id']}", headers=auth_header(user_token)
        ).json()
        if row["status"] in {"done", "failed"}:
            break
        time.sleep(0.05)

    assert row["status"] == "done", row
    assert row["text"]


def test_audio_playback_is_restricted_to_owner_and_admin(
    client, user_token, admin_token, engine, sync_jobs
):
    created = upload(client, user_token).json()

    assert client.get(
        f"/api/transcripts/{created['id']}/audio", headers=auth_header(user_token)
    ).status_code == 200
    assert client.get(
        f"/api/transcripts/{created['id']}/audio", headers=auth_header(admin_token)
    ).status_code == 200


def test_audio_of_another_user_is_404(client, user_token, admin_token, engine, sync_jobs):
    # Admin tai len, user thuong khong duoc nghe.
    created = upload(client, admin_token).json()
    assert client.get(
        f"/api/transcripts/{created['id']}/audio", headers=auth_header(user_token)
    ).status_code == 404


def test_deleting_transcript_removes_the_audio_file(client, user_token, engine, sync_jobs):
    created = upload(client, user_token).json()

    with SessionLocal() as db:
        path = db.get(Transcript, created["id"]).audio_path
    assert Path(path).is_file()

    assert client.delete(
        f"/api/transcripts/{created['id']}", headers=auth_header(user_token)
    ).status_code == 204
    assert not Path(path).exists()


def test_audio_endpoint_404s_when_the_file_is_gone(client, user_token, engine, sync_jobs):
    created = upload(client, user_token).json()

    with SessionLocal() as db:
        Path(db.get(Transcript, created["id"]).audio_path).unlink()

    assert client.get(
        f"/api/transcripts/{created['id']}/audio", headers=auth_header(user_token)
    ).status_code == 404
