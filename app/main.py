import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app.config import get_settings
from app.database import Base, engine
from app.models import Transcript, User  # noqa: F401 - dang ky bang truoc create_all
from app.routers import auth, transcribe, transcripts, users
from app.services import jobs

logging.basicConfig(
    level=logging.INFO, format="%(asctime)s %(levelname)-7s %(name)s: %(message)s"
)

settings = get_settings()
WEB_DIR = Path(__file__).resolve().parent.parent / "web"


@asynccontextmanager
async def lifespan(app: FastAPI):
    # Du cho du an nho. Khi schema bat dau doi thi chuyen sang Alembic.
    Base.metadata.create_all(bind=engine)
    Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
    yield
    # Khong cho job dang chay xong: uvicorn --reload se treo o day.
    jobs.shutdown_executor(wait=False)


app = FastAPI(
    title="Whisper STT",
    description="Chuyen giong noi thanh van ban, kem tai khoan va lich su.",
    version="2.0.0",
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
app.include_router(transcribe.router)


@app.get("/health", tags=["health"])
def health() -> dict[str, str]:
    return {"status": "ok"}


if settings.serve_frontend and WEB_DIR.is_dir():
    # Mount sau cung: cac route /api va /health o tren duoc uu tien.
    app.mount("/assets", StaticFiles(directory=WEB_DIR / "assets"), name="assets")
    app.mount("/js", StaticFiles(directory=WEB_DIR / "js"), name="js")

    @app.get("/", include_in_schema=False)
    def index() -> FileResponse:
        return FileResponse(WEB_DIR / "index.html")
