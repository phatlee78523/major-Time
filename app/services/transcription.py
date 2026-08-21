"""Lop bao quanh Whisper.

Toan bo phan router khong biet gi ve Whisper - no chi goi `get_engine()`. Muon
doi sang backend khac (API ben ngoai, model tu train) thi viet them mot class
co ham `transcribe()` va khai bao trong `_build_engine`.
"""

from __future__ import annotations

import logging
import threading
from dataclasses import dataclass
from typing import Protocol

from app.config import get_settings

logger = logging.getLogger(__name__)
settings = get_settings()


class TranscriptionUnavailable(RuntimeError):
    """Khong nap duoc backend Whisper nao."""


@dataclass(slots=True)
class TranscriptionResult:
    text: str
    language: str | None = None
    duration_seconds: float | None = None


class Engine(Protocol):
    name: str

    def transcribe(self, audio_path: str, language: str | None = None) -> TranscriptionResult:
        ...


class FasterWhisperEngine:
    """faster-whisper (CTranslate2) - nhanh hon nhieu tren CPU."""

    name = "faster-whisper"

    def __init__(self) -> None:
        from faster_whisper import WhisperModel

        self._model = WhisperModel(
            settings.whisper_model,
            device=settings.whisper_device,
            compute_type=settings.whisper_compute_type,
        )

    def transcribe(self, audio_path: str, language: str | None = None) -> TranscriptionResult:
        segments, info = self._model.transcribe(audio_path, language=language)
        # segments la generator - phai duyet het thi moi co van ban.
        text = "".join(segment.text for segment in segments).strip()
        return TranscriptionResult(
            text=text,
            language=getattr(info, "language", None) or language,
            duration_seconds=getattr(info, "duration", None),
        )


class OpenAIWhisperEngine:
    """Goi openai-whisper ban goc."""

    name = "openai-whisper"

    def __init__(self) -> None:
        import whisper

        self._model = whisper.load_model(
            settings.whisper_model, device=settings.whisper_device
        )

    def transcribe(self, audio_path: str, language: str | None = None) -> TranscriptionResult:
        result = self._model.transcribe(audio_path, language=language)
        segments = result.get("segments") or []
        duration = float(segments[-1]["end"]) if segments else None
        return TranscriptionResult(
            text=(result.get("text") or "").strip(),
            language=result.get("language") or language,
            duration_seconds=duration,
        )


_ENGINES: dict[str, type] = {
    "faster-whisper": FasterWhisperEngine,
    "openai-whisper": OpenAIWhisperEngine,
}

_engine: Engine | None = None
# Nap model ton vai giay va rat nang RAM. Khoa de hai request den cung luc
# khong nap hai ban.
_engine_lock = threading.Lock()


def _build_engine() -> Engine:
    backend = settings.whisper_backend.strip().lower()

    if backend == "none":
        raise TranscriptionUnavailable(
            "WHISPER_BACKEND=none - chuc nang chuyen giong noi dang tat."
        )

    candidates = list(_ENGINES) if backend == "auto" else [backend]
    if backend != "auto" and backend not in _ENGINES:
        raise TranscriptionUnavailable(
            f"WHISPER_BACKEND={backend!r} khong hop le. Chon: auto, none, "
            f"{', '.join(_ENGINES)}."
        )

    errors: list[str] = []
    for name in candidates:
        try:
            engine = _ENGINES[name]()
        except ImportError as exc:
            errors.append(f"{name}: chua cai ({exc})")
        except Exception as exc:  # model sai ten, thieu RAM, khong co ffmpeg...
            errors.append(f"{name}: {exc}")
        else:
            logger.info("Da nap backend %s (model=%s)", name, settings.whisper_model)
            return engine

    raise TranscriptionUnavailable(
        "Khong nap duoc backend Whisper nao. Chi tiet: "
        + " | ".join(errors)
        + ". Cai bang: pip install faster-whisper"
    )


def get_engine() -> Engine:
    """Tra ve engine dung chung, nap lan dau tien duoc goi."""
    global _engine
    if _engine is None:
        with _engine_lock:
            if _engine is None:  # kiem tra lai sau khi gianh duoc khoa
                _engine = _build_engine()
    return _engine


def engine_status() -> dict:
    """Trang thai cho frontend hien thi, khong nap model."""
    backend = settings.whisper_backend.strip().lower()
    if backend == "none":
        return {"available": False, "loaded": False, "backend": None,
                "model": None, "detail": "Chuc nang dang tat (WHISPER_BACKEND=none)."}

    if _engine is not None:
        return {"available": True, "loaded": True, "backend": _engine.name,
                "model": settings.whisper_model, "detail": "San sang."}

    # Chua nap: chi kiem tra co import duoc khong, khong dung model.
    import importlib.util

    modules = {"faster-whisper": "faster_whisper", "openai-whisper": "whisper"}
    names = list(_ENGINES) if backend == "auto" else [backend]
    for name in names:
        module = modules.get(name)
        if module and importlib.util.find_spec(module) is not None:
            return {"available": True, "loaded": False, "backend": name,
                    "model": settings.whisper_model,
                    "detail": "Model se duoc nap o lan chuyen doi dau tien."}

    return {"available": False, "loaded": False, "backend": None,
            "model": settings.whisper_model,
            "detail": "Chua cai backend nao. Chay: pip install faster-whisper"}


def reset_engine() -> None:
    """Chi dung trong test."""
    global _engine
    with _engine_lock:
        _engine = None
