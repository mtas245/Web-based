# EduSub v2 – fünfstufiger Registrierungsassistent

Implemented in `frontend/src/RegisterForm.jsx` with a new `POST /api/v1/auth/register-guided` endpoint. The previous `POST /api/v1/auth/register` remains available for existing tests and old API clients.

## User flow

1. **Konto**: full name, email address, phone number, password and confirmation.
2. **Ausbildung**: qualified teacher or student, educational institution, degree/study program, student semester where relevant.
3. **Nachweise**: one to three synthetic documents (PDF/JPEG/PNG; up to 10 MiB each).
4. **Unterrichtsprofil**: requested subjects and school stages from the public subject catalog, years of teaching experience and optional notes. These are self-declared preferences and **do not grant verified qualifications**.
5. **Überprüfung**: read-only summary and a single final submission.

Upon successful submission, the backend creates the user, subject preferences, education details, private document IDs, and a **pending review** record in one database transaction. An invalid input never creates an account; storage/database failures roll back persistence and clean up new uploads. The UI clears passwords and file references on success, and the teacher may sign in to track the existing verification workflow. Platform admins can see the declared education fields and attach explicitly verified subject/stage scopes following review.

The public subject catalog is exposed via `GET /api/v1/auth/registration-subjects`; no account data is returned.

## Schema

Adds `TeacherOnboarding` with institution, program name, semester, teaching experience and optional teaching notes. Migration `2026_11_onboarding_v1` is tracked in `schema_migrations` and adds the table without modifying historical accounts or verified scopes.

**Before starting the backend with an existing database**, stop the API, use SQLite's online backup API or a stopped-service filesystem copy to back up `backend/edusub.db`, then pull and restart the API. The migration test checks idempotence and preservation of the legacy user approvals.

## Validation and privacy

- Frontend validates each step to help the user; backend independently enforces password length, educational details, student semester (1–14), experience (0–60), known subject IDs, no duplicate subject IDs, and the existing document validations.
- Files and passwords stay in React component memory during the wizard; no localStorage-based wizard draft is used.
- Reviewers **must not** equate preferred subjects, diploma names, institutions or student semesters with verified teaching eligibility.
- The public catalog must be seeded by a school administrator before a user can complete subject selection.
- Use only synthetic documents and fictitious personal details in development; scanner and production retention/erasure processes are not complete.
- Existing already registered teachers continue their existing flow; the new wizard is used for new accounts. Editing education and preferred subjects after submission is not yet part of this increment.
- The legacy `/teachers/{id}/approve` API still exists during cutover and must not be considered evidence of verification.
- Cross-step integration and end-to-end browser testing are required before claiming complete acceptance.

## Local tests

```powershell
cd C:\Users\Kirta\Web-based\backend
.\.venv\Scripts\python.exe -m pytest -q
cd ..\frontend
npm test
npm run build
```

Test with a *fresh synthetic account* so the registered email is not already in the database. Verify that the platform review queue contains the new pending teacher, education details and private evidence.
