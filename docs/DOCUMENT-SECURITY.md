# EduSub v2 – private qualification-document security (first implementation)

The existing `POST /api/v1/auth/register` multipart endpoint supports optional `documents` uploads. Uploaded files are **not required** in the current registration form; the complete multi-stage verification process will be implemented separately.

## Rules enforced by the API

- Maximum **three** files per registration, **10 MiB each**.
- Allowed extensions: `.pdf`, `.jpg`, `.jpeg`, `.png`.
- MIME declaration must match the extension (or be generic octet-stream); the first bytes must match the expected PDF/JPEG/PNG signature.
- Uploaded names are never used to create storage paths. The server generates random opaque document IDs.
- Originals are stored under the backend's private `uploads/documents/` directory, not under the publicly mounted profile-picture path.
- A successful registration commits both the user metadata and document identifiers to SQLite. Invalid files are rejected **before** user creation. Exceptions during storage/database persistence roll back user creation and remove newly written files.
- Document retrieval: `GET /api/v1/auth/documents/{teacher_id}/{document_id}`. Authentication is required. Only the owning teacher or a platform administrator can download. A school administrator and other teachers are forbidden.
- `GET /api/v1/auth/me`, `GET /api/v1/profile/` and platform-admin `/teachers` responses contain opaque `document_ids`, not filesystem paths.
- The legacy `DELETE /api/v1/teachers/{teacher_id}/reject` removes the newly stored private documents along with the deleted account. The planned verification-state model will replace destructive account rejection.

## Compatibility and important limitations

**Existing document records:** The older `User.documents_path` format stores paths and is not migrated here. Old path-form records are intentionally excluded from the new download API; they will require a controlled migration and review. Never delete the old uploads directory before that migration or backup.

**File format validation:** Signatures are a lightweight filter, *not* full document parsing, malware detection or proof of a genuine diploma. Before serving real user documents from an Internet-exposed deployment, add a stricter parser/scanning strategy, request-size enforcement at the reverse proxy, content-security controls and operational retention/deletion policies. The FastAPI multipart parser may spool request data before application-level per-file size checks run.

**Storage:** The storage folder must be protected by OS permissions, backups and deployment access controls. For production use, configure reverse-proxy limits and monitor disk space. Access is denied by the application but still depends on filesystem isolation.

**Data model:** Document IDs are temporarily stored as comma-separated opaque identifiers in the legacy column to avoid an ad hoc SQLite schema migration. The planned versioned migration must introduce an evidence-document table with owner, verification metadata and retention records.

**Review policy:** Existing teacher approval only controls `is_approved` and does not yet verify specific grades or subjects. No existing approval should be interpreted as proof of scoped credentials.

## Test locally

From `backend/`:

```powershell
.\.venv\Scripts\python.exe -m pytest -q
```

The added `tests/test_document_security.py` uses an in-memory SQLite database and pytest temporary directories. It checks allowed downloads, forbidden access, invalid type/signature, empty/oversize files, file-count limits, rollback after simulated storage failure and deletion cleanup. **Tests are not considered passed until verified by the local environment or CI.**

For manual review, use **fake credentials only**. Never upload real diplomas or personal identity documents into an unreviewed development instance.
