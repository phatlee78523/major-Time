"""Lich su transcript. User chi thay ban ghi cua minh, admin thay tat ca."""

import mimetypes
from pathlib import Path
from typing import Annotated

from fastapi import APIRouter, HTTPException, Query, status
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select

from app.core.deps import CurrentUser, DbSession
from app.models.transcript import Transcript, TranscriptStatus
from app.models.user import UserRole
from app.schemas.common import Page
from app.schemas.transcript import TranscriptCreate, TranscriptRead, TranscriptUpdate
from app.services import storage

router = APIRouter(prefix="/api/transcripts", tags=["transcripts"])


def _get_visible_or_404(db: DbSession, transcript_id: int, user) -> Transcript:
    transcript = db.get(Transcript, transcript_id)
    # Ban ghi cua nguoi khac tra 404 chu khong phai 403: khong lo la id do co ton tai.
    if transcript is None or (
        transcript.user_id != user.id and user.role is not UserRole.ADMIN
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Khong tim thay ban ghi."
        )
    return transcript


@router.get("", response_model=Page[TranscriptRead])
def list_transcripts(
    current_user: CurrentUser,
    db: DbSession,
    q: Annotated[str | None, Query(description="Tim theo ten file hoac noi dung")] = None,
    status_filter: Annotated[TranscriptStatus | None, Query(alias="status")] = None,
    user_id: Annotated[
        int | None, Query(description="Chi admin: xem lich su cua mot user cu the")
    ] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
    offset: Annotated[int, Query(ge=0)] = 0,
) -> Page[TranscriptRead]:
    filters = []

    if current_user.role is UserRole.ADMIN:
        # Admin khong truyen user_id thi xem toan bo he thong.
        if user_id is not None:
            filters.append(Transcript.user_id == user_id)
    else:
        if user_id is not None and user_id != current_user.id:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Khong the xem lich su cua nguoi khac.",
            )
        filters.append(Transcript.user_id == current_user.id)

    if q:
        pattern = f"%{q.strip().lower()}%"
        filters.append(
            or_(
                func.lower(Transcript.filename).like(pattern),
                func.lower(func.coalesce(Transcript.text, "")).like(pattern),
            )
        )
    if status_filter is not None:
        filters.append(Transcript.status == status_filter)

    total = db.scalar(select(func.count()).select_from(Transcript).where(*filters))
    rows = db.scalars(
        select(Transcript)
        .where(*filters)
        .order_by(Transcript.created_at.desc(), Transcript.id.desc())
        .limit(limit)
        .offset(offset)
    ).all()

    return Page[TranscriptRead](
        items=[TranscriptRead.model_validate(t) for t in rows],
        total=total or 0,
        limit=limit,
        offset=offset,
    )


@router.post("", response_model=TranscriptRead, status_code=status.HTTP_201_CREATED)
def create_transcript(
    payload: TranscriptCreate, current_user: CurrentUser, db: DbSession
) -> Transcript:
    """Luu ket qua mot lan chay Whisper vao lich su cua user dang dang nhap."""
    transcript = Transcript(user_id=current_user.id, **payload.model_dump())
    db.add(transcript)
    db.commit()
    db.refresh(transcript)
    return transcript


@router.get("/{transcript_id}", response_model=TranscriptRead)
def get_transcript(
    transcript_id: int, current_user: CurrentUser, db: DbSession
) -> Transcript:
    return _get_visible_or_404(db, transcript_id, current_user)


@router.patch("/{transcript_id}", response_model=TranscriptRead)
def update_transcript(
    transcript_id: int,
    payload: TranscriptUpdate,
    current_user: CurrentUser,
    db: DbSession,
) -> Transcript:
    transcript = _get_visible_or_404(db, transcript_id, current_user)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(transcript, field, value)
    db.add(transcript)
    db.commit()
    db.refresh(transcript)
    return transcript


@router.get("/{transcript_id}/audio")
def get_transcript_audio(
    transcript_id: int, current_user: CurrentUser, db: DbSession
) -> FileResponse:
    """Phat lai file goc de doi chieu voi ban ghi."""
    transcript = _get_visible_or_404(db, transcript_id, current_user)
    if not transcript.audio_path or not Path(transcript.audio_path).is_file():
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="File audio khong con tren may chu.",
        )
    media_type = mimetypes.guess_type(transcript.audio_path)[0] or "application/octet-stream"
    return FileResponse(
        transcript.audio_path, media_type=media_type, filename=transcript.filename
    )


@router.delete("/{transcript_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transcript(
    transcript_id: int, current_user: CurrentUser, db: DbSession
) -> None:
    transcript = _get_visible_or_404(db, transcript_id, current_user)
    audio_path = transcript.audio_path
    db.delete(transcript)
    db.commit()
    # Xoa file sau khi commit: DB moi la nguon su that, file mo coi it hai hon
    # la ban ghi tro toi file da bien mat.
    storage.delete_audio(audio_path)
