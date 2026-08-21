from collections.abc import Generator

from sqlalchemy import create_engine, event
from sqlalchemy.engine import Engine
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings

settings = get_settings()


class Base(DeclarativeBase):
    pass


def _engine_kwargs(url: str) -> dict:
    if url.startswith("sqlite"):
        # SQLite mac dinh chan viec dung connection tu nhieu thread, ma FastAPI
        # chay handler tren threadpool.
        return {"connect_args": {"check_same_thread": False}}
    # MySQL/TiDB dong connection nhan roi; recycle truoc khi cham nguong do.
    return {"pool_pre_ping": True, "pool_recycle": 280}


engine = create_engine(
    settings.database_url, echo=settings.sql_echo, **_engine_kwargs(settings.database_url)
)

if settings.database_url.startswith("sqlite"):

    @event.listens_for(Engine, "connect")
    def _sqlite_enable_foreign_keys(dbapi_connection, connection_record):  # noqa: ANN001
        # SQLite tat rang buoc khoa ngoai theo mac dinh.
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


SessionLocal = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)


def get_db() -> Generator[Session, None, None]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
