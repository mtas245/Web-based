from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.responses import FileResponse
from pathlib import Path
import os

from database import create_db_and_tables
from routers import auth, requests, applications, subjects, teachers, dashboard, profile, schools, verification, assignment_groups
from models.school import School  # noqa: F401 - register SQLModel metadata
from models import verification as verification_models  # noqa: F401

app = FastAPI(
    title="EduSub API",
    description="Substitute Teacher Coordination Platform — FHNW Web-based Applications HS26",
    version="1.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173"],  # Vite dev server; production uses same origin
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Profile pictures may be displayed in the UI. Teacher qualification documents
# are private and MUST NOT be exposed through StaticFiles.
# Private documents are never mounted. Keep profile images public as in development.
DATA_DIR = os.environ.get("EDUSUB_DATA_DIR")
PROFILE_PICTURE_DIR = (
    Path(DATA_DIR).expanduser().resolve() / "profile_pictures"
    if DATA_DIR else Path("uploads/profile_pictures")
)
PROFILE_PICTURE_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/uploads/profile_pictures", StaticFiles(directory=str(PROFILE_PICTURE_DIR)), name="profile_pictures")

# Routers
PREFIX = "/api/v1"
app.include_router(auth.router,         prefix=PREFIX)
app.include_router(requests.router,     prefix=PREFIX)
app.include_router(applications.router, prefix=PREFIX)
app.include_router(subjects.router,     prefix=PREFIX)
app.include_router(teachers.router,     prefix=PREFIX)
app.include_router(dashboard.router,    prefix=PREFIX)
app.include_router(profile.router,      prefix=PREFIX)
app.include_router(schools.router,      prefix=PREFIX)
app.include_router(verification.router, prefix=PREFIX)
app.include_router(assignment_groups.router, prefix=PREFIX)


@app.on_event("startup")
def on_startup():
    create_db_and_tables()


# Docker builds React into this directory; development continues to use Vite.
FRONTEND_DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist"


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/")
def root():
    if (FRONTEND_DIST / "index.html").is_file():
        return FileResponse(FRONTEND_DIST / "index.html")
    return {"message": "EduSub API is running"}


# Mount only the built frontend, after all API routes and /docs have been declared.
# Qualification documents remain outside this public tree.
if FRONTEND_DIST.is_dir():
    app.mount("/", StaticFiles(directory=str(FRONTEND_DIST), html=True), name="frontend")
