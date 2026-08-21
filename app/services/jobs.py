"""Hang doi chay Whisper nen.

Giai ma audio mat tu vai giay den vai phut. Neu lam ngay trong request thi
trinh duyet treo va nginx/uvicorn se cat ket noi. Endpoint chi tao ban ghi
roi day viec sang day, frontend hoi lai trang thai sau.
"""

from __future__ import annotations

import logging
from concurrent.futures import ThreadPoolExecutor

from app.config import get_settings
from app.database import SessionLocal
from app.models import Transcript, TranscriptStatus
from app.services import storage
from app.services.transcription import get_engine

logger = logging.getLogger(__name__)
settings = get_settings()

_executor: ThreadPoolExecutor | None = None


def get_executor() -> ThreadPoolExecutor:
    global _executor
    if _executor is None:
        # Gioi han so luong: moi tien trinh Whisper an gan het mot loi CPU.
        _executor = ThreadPoolExecutor(
            max_workers=max(1, settings.transcription_workers),
            thread_name_prefix="transcribe",
        )
    return _executor


def shutdown_executor(wait: bool = False) -> None:
    global _executor
    if _executor is not None:
        _executor.shutdown(wait=wait, cancel_futures=not wait)
        _executor = None


def _set_status(
    transcript_id: int, status: TranscriptStatus, **fields
) -> Transcript | None:
    with SessionLocal() as db:
        row = db.get(Transcript, transcript_id)
        if row is None:
            return None
        row.status = status
        for key, value in fields.items():
            setattr(row, key, value)
        db.add(row)
        db.commit()
        db.refresh(row)
        return row


def run_transcription(transcript_id: int, audio_path: str, language: str | None) -> None:
    """Chay trong thread rieng. Khong duoc nem loi ra ngoai."""
    if _set_status(transcript_id, TranscriptStatus.PROCESSING) is None:
        # Ban ghi bi xoa truoc khi den luot - bo file va thoi.
        storage.delete_audio(audio_path)
        return

    try:
        engine = get_engine()
        result = engine.transcribe(audio_path, language=language)
    except Exception as exc:
        logger.exception("Transcript %s that bai", transcript_id)
        _set_status(
            transcript_id,
            TranscriptStatus.FAILED,
            error_message=str(exc)[:1024],
        )
    else:
        _set_status(
            transcript_id,
            TranscriptStatus.DONE,
            text=result.text,
            language=result.language,
            duration_seconds=result.duration_seconds,
            model_name=settings.whisper_model,
            error_message=None,
        )
        logger.info("Transcript %s xong (%s ky tu)", transcript_id, len(result.text))
    finally:
        if not settings.keep_audio_files:
            storage.delete_audio(audio_path)
            _set_status_audio_cleared(transcript_id)


def _set_status_audio_cleared(transcript_id: int) -> None:
    with SessionLocal() as db:
        row = db.get(Transcript, transcript_id)
        if row is not None:
            row.audio_path = None
            db.add(row)
            db.commit()


def submit(transcript_id: int, audio_path: str, language: str | None) -> None:
    get_executor().submit(run_transcription, transcript_id, audio_path, language)
