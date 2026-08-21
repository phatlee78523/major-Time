from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.models.transcript import TranscriptStatus

# `model_name` dung vao namespace duoc Pydantic v2 bao ve -> tat canh bao.
_CFG = ConfigDict(protected_namespaces=())


class TranscriptCreate(BaseModel):
    model_config = _CFG

    filename: str = Field(max_length=512)
    language: str | None = Field(default=None, max_length=16)
    duration_seconds: float | None = Field(default=None, ge=0)
    model_name: str | None = Field(default=None, max_length=64)
    text: str | None = None
    status: TranscriptStatus = TranscriptStatus.DONE
    error_message: str | None = Field(default=None, max_length=1024)


class TranscriptUpdate(BaseModel):
    model_config = _CFG

    text: str | None = None
    language: str | None = Field(default=None, max_length=16)
    duration_seconds: float | None = Field(default=None, ge=0)
    status: TranscriptStatus | None = None
    error_message: str | None = Field(default=None, max_length=1024)


class TranscriptRead(BaseModel):
    model_config = ConfigDict(from_attributes=True, protected_namespaces=())

    id: int
    user_id: int
    filename: str
    language: str | None
    duration_seconds: float | None
    model_name: str | None
    text: str | None
    status: TranscriptStatus
    error_message: str | None
    has_audio: bool = False
    created_at: datetime
