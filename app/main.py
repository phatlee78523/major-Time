from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.config import get_settings
from app.database import Base, engine
from app.models import Transcript, User  # noqa: F401 - dang ky bang truoc create_all
from app.routers import auth, transcripts, users

settings = get_settings()


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Du cho du an nho. Khi schema bat dau doi thi chuyen sang Alembic.
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title="Whisper STT - Tai khoan & Lich su",
    description="Dang ky/dang nhap, phan quyen admin-user, lich su transcript theo user.",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(transcripts.router)


@app.get("/health", tags=["health"])
def health() -> dict[str, str]:
    return {"status": "ok"}
