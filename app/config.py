from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env", env_file_encoding="utf-8", extra="ignore"
    )

    # Khong co gia tri mac dinh: thieu JWT_SECRET thi app phai chet ngay luc khoi dong,
    # thay vi chay tiep voi mot khoa doan duoc.
    jwt_secret: str
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 30
    refresh_token_expire_days: int = 14

    database_url: str = "sqlite:///./whisper_stt.db"
    sql_echo: bool = False

    cors_origins: str = "*"
    allow_public_registration: bool = True

    # --- Upload ---
    upload_dir: str = "./uploads"
    max_upload_mb: int = 200
    keep_audio_files: bool = True

    # --- Whisper ---
    # auto = thu faster-whisper truoc, roi den openai-whisper. none = tat han.
    whisper_backend: str = "auto"
    whisper_model: str = "base"
    whisper_device: str = "cpu"
    whisper_compute_type: str = "int8"
    # So file duoc giai ma dong thoi. Whisper an CPU rat nang, de cao se lam
    # ca may nghen chu khong nhanh hon.
    transcription_workers: int = 1

    # --- Frontend ---
    serve_frontend: bool = True

    @property
    def cors_origin_list(self) -> list[str]:
        if self.cors_origins.strip() == "*":
            return ["*"]
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def max_upload_bytes(self) -> int:
        return self.max_upload_mb * 1024 * 1024


@lru_cache
def get_settings() -> Settings:
    return Settings()
