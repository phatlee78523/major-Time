"""Nhan file audio, xep vao hang doi Whisper."""

from __future__ import annotations

import logging
from typing import Annotated, Iterator

from fastapi import APIRouter, File, Form, HTTPException, UploadFile, status

from app.core.deps import CurrentUser, DbSession
from app.models import Transcript, TranscriptStatus
from app.schemas.transcript import TranscriptRead
from app.services import jobs, storage
from app.services.transcription import engine_status

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/transcribe", tags=["transcribe"])

_CHUNK = 1024 * 1024


def _chunks(fileobj, size: int = _CHUNK) -> Iterator[bytes]:
    while True:
        chunk = fileobj.read(size)
        if not chunk:
            return
        yield chunk


@router.get("/status")
def status_() -> dict:
    """Frontend goi truoc de biet co nen hien nut tai len hay khong."""
    return engine_status()


@router.post("", response_model=TranscriptRead, status_code=status.HTTP_202_ACCEPTED)
def transcribe(
    current_user: CurrentUser,
    db: DbSession,
    file: Annotated[UploadFile, File(description="File audio can chuyen doi")],
    language: Annotated[str | None, Form(description="Ma ngon ngu, bo trong = tu nhan dien")] = None,
) -> Transcript:
    info = engine_status()
    if not info["available"]:
        # Tra loi ngay thay vi nhan file roi that bai o duoi - nguoi dung khong
        # phai cho tai len 100 MB moi biet.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=info["detail"]
        )

    original_name = storage.safe_filename(file.filename or "audio")
    try:
        storage.ensure_supported(file.filename or "")
    except storage.UnsupportedAudioType as exc:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"{exc} Ho tro: {', '.join(sorted(storage.ALLOWED_EXTENSIONS))}",
        ) from None

    try:
        audio_path, size = storage.save_stream(
            _chunks(file.file), user_id=current_user.id, filename=file.filename or ""
        )
    except storage.UploadTooLarge as exc:
        # 413 dat thang bang so: Starlette da doi ten hang so nay giua cac ban.
        raise HTTPException(status_code=413, detail=str(exc)) from None
    except ValueError as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)
        ) from None

    row = Transcript(
        user_id=current_user.id,
        filename=original_name,
        audio_path=str(audio_path),
        language=(language or "").strip() or None,
        status=TranscriptStatus.PENDING,
    )
    db.add(row)
    try:
        db.commit()
    except Exception:
        # Khong de lai file mo coi khi khong ghi duoc ban ghi.
        db.rollback()
        storage.delete_audio(str(audio_path))
        raise
    db.refresh(row)

    logger.info(
        "Nhan %s (%.1f MB) tu user %s -> transcript %s",
        original_name, size / 1024 / 1024, current_user.id, row.id,
    )
    jobs.submit(row.id, str(audio_path), row.language)
    return row
