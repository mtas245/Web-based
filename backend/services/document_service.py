"""Private qualification-document storage.

The legacy User.documents_path column is retained until the versioned migration.
New uploads store only opaque random identifiers in that column.
Legacy path-based entries are intentionally not downloadable from the new API.
"""
import os
import re
import secrets
from pathlib import Path

from fastapi import HTTPException, UploadFile

MAX_DOCUMENT_BYTES = 10 * 1024 * 1024
MAX_DOCUMENTS = 3
# Private qualification files must share the durable deployment volume, not public static files.
_DATA_DIR = os.environ.get("EDUSUB_DATA_DIR")
PRIVATE_DOCUMENT_DIR = (
    Path(_DATA_DIR).expanduser().resolve() / "documents"
    if _DATA_DIR else Path(__file__).resolve().parents[1] / "uploads" / "documents"
)
DOCUMENT_ID_PATTERN = re.compile(r"[0-9a-f]{32}\.(?:pdf|jpg|png)\Z")
ALLOWED_TYPES = {
    ".pdf": ("application/pdf", b"%PDF-"),
    ".png": ("image/png", b"\x89PNG\r\n\x1a\n"),
    ".jpg": ("image/jpeg", b"\xff\xd8\xff"),
}


async def validate_documents(files: list[UploadFile]) -> list[tuple[str, bytes]]:
    """Read bounded upload bodies before creating any account or saving any file."""
    nonempty = [item for item in files if item.filename]
    if len(nonempty) != len(files) or len(nonempty) > MAX_DOCUMENTS:
        raise HTTPException(422, detail="Provide at most three named qualification documents")

    validated: list[tuple[str, bytes]] = []
    for item in nonempty:
        # Never trust client paths or MIME declarations.
        suffix = Path(item.filename.replace("\\", "/").split("/")[-1]).suffix.lower()
        if suffix == ".jpeg":
            suffix = ".jpg"
        expected = ALLOWED_TYPES.get(suffix)
        if expected is None:
            raise HTTPException(422, detail="Only PDF, JPEG and PNG documents are allowed")
        declared = item.content_type
        if declared not in (None, "", "application/octet-stream", expected[0]):
            raise HTTPException(422, detail="Document type does not match its filename")
        body = await item.read(MAX_DOCUMENT_BYTES + 1)
        if not body:
            raise HTTPException(422, detail="Qualification documents cannot be empty")
        if len(body) > MAX_DOCUMENT_BYTES:
            raise HTTPException(413, detail="Document exceeds the 10 MB limit")
        if not body.startswith(expected[1]):
            raise HTTPException(422, detail="Document content does not match its type")
        validated.append((suffix, body))
    return validated


def save_documents(validated: list[tuple[str, bytes]]) -> list[str]:
    """Write private, unpredictable filenames; remove partial writes on failure."""
    PRIVATE_DOCUMENT_DIR.mkdir(mode=0o700, parents=True, exist_ok=True)
    stored: list[str] = []
    try:
        for suffix, body in validated:
            identifier = f"{secrets.token_hex(16)}{suffix}"
            destination = PRIVATE_DOCUMENT_DIR / identifier
            # Exclusive create prevents accidental overwrite.
            with destination.open("xb") as handle:
                stored.append(identifier)
                if os.name != "nt":
                    os.fchmod(handle.fileno(), 0o600)
                handle.write(body)
    except Exception:
        delete_documents(stored)
        raise
    return stored


def delete_documents(identifiers: list[str]) -> None:
    for identifier in identifiers:
        if DOCUMENT_ID_PATTERN.fullmatch(identifier):
            (PRIVATE_DOCUMENT_DIR / identifier).unlink(missing_ok=True)


def document_ids(user) -> list[str]:
    """Expose opaque IDs only. Do not expose the old internal filesystem paths."""
    return [
        value for value in (user.documents_path or "").split(",")
        if DOCUMENT_ID_PATTERN.fullmatch(value)
    ]


def document_file(user, identifier: str) -> Path:
    if not DOCUMENT_ID_PATTERN.fullmatch(identifier) or identifier not in document_ids(user):
        raise HTTPException(404, detail="Document not found")
    destination = PRIVATE_DOCUMENT_DIR / identifier
    if not destination.is_file():
        raise HTTPException(404, detail="Document not found")
    return destination
