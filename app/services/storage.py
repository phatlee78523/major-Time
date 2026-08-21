"""Luu file audio tai len xuong dia."""

from __future__ import annotations

import logging
import os
import re
import uuid
from pathlib import Path

from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()

ALLOWED_EXTENSIONS = {
    ".mp3", ".wav", ".m4a", ".mp4", ".mpeg", ".mpga",
    ".webm", ".ogg", ".oga", ".flac", ".aac", ".wma", ".opus",
}

_UNSAFE = re.compile(r"[^A-Za-z0-9._-]+")


class UploadTooLarge(Exception):
    def __init__(self, limit_bytes: int) -> None:
        self.limit_bytes = limit_bytes
        super().__init__(f"File vuot qua {limit_bytes // (1024 * 1024)} MB.")


class UnsupportedAudioType(Exception):
    def __init__(self, extension: str) -> None:
        self.extension = extension
        super().__init__(f"Dinh dang {extension or '(khong ro)'} khong duoc ho tro.")


def safe_filename(name: str, *, fallback: str = "audio") -> str:
    """Bo duong dan va ky tu la, giu lai phan doc duoc de hien thi."""
    base = os.path.basename(name or "").strip()
    base = _UNSAFE.sub("_", base).strip("._")
    return base[:200] or fallback


def extension_of(name: str) -> str:
    return Path(name or "").suffix.lower()


def ensure_supported(filename: str) -> str:
    ext = extension_of(filename)
    if ext not in ALLOWED_EXTENSIONS:
        raise UnsupportedAudioType(ext)
    return ext


def user_upload_dir(user_id: int) -> Path:
    path = Path(settings.upload_dir).resolve() / str(user_id)
    path.mkdir(parents=True, exist_ok=True)
    return path


def save_stream(chunks, *, user_id: int, filename: str) -> tuple[Path, int]:
    """Ghi dan tung chunk xuong dia, huy ngay khi vuot han muc.

    Doc dan thay vi `await file.read()` mot lan: file 200 MB doc het vao RAM se
    lam sap tien trinh khi co vai nguoi tai len cung luc.
    """
    ext = ensure_supported(filename)
    target = user_upload_dir(user_id) / f"{uuid.uuid4().hex}{ext}"
    limit = settings.max_upload_bytes
    total = 0

    try:
        with target.open("wb") as fh:
            for chunk in chunks:
                if not chunk:
                    continue
                total += len(chunk)
                if total > limit:
                    raise UploadTooLarge(limit)
                fh.write(chunk)
    except BaseException:
        target.unlink(missing_ok=True)
        raise

    if total == 0:
        target.unlink(missing_ok=True)
        raise ValueError("File rong.")

    return target, total


def delete_audio(path: str | None) -> None:
    if not path:
        return
    try:
        Path(path).unlink(missing_ok=True)
    except OSError as exc:  # quyen truy cap, dia loi - khong dang de hong request
        logger.warning("Khong xoa duoc file audio %s: %s", path, exc)
