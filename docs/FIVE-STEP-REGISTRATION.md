# EduSub v2 — Five-Stage Guided Teacher Registration

Implemented in `frontend/src/RegisterForm.jsx` using `POST /api/v1/auth/register-guided`. The earlier `POST /api/v1/auth/register` remains available for compatibility with existing tests and API clients.

## User flow

1. **Account:** full name, email address, telephone number, password and confirmation.
2. **Education:** qualified teacher or student, institution, degree/study program and semester for students.
3. **Supporting evidence:** one to three fictional documents (PDF/JPEG/PNG, up to 10 MiB per file).
4. **Teaching preferences:** desired subjects and education stages from the public subject catalog, years of experience and optional notes. Self-declared preferences **do not grant verified qualifications**.
5. **Review and submit:** read-only summary and a single final submission.

On success, the backend creates the account, preferences, education details, private document IDs and a pending verification record in a transaction. Invalid input does not create an account. Storage/database failures roll back persistence and clean up new uploads. The UI clears passwords and file references. Teachers can sign in to track verification; platform administrators review the declared details and explicitly assign verified subject/stage scopes.

The public catalog is available at `GET /api/v1/auth/registration-subjects` without returning account data.

## Schema and migration

`TeacherOnboarding` stores institution, program, semester, teaching experience and optional notes. The additive migration `2026_11_onboarding_v1` is tracked in `schema_migrations` and does not rewrite historical accounts or verified scopes.

Before upgrading an existing local database, stop the backend and use SQLite's online backup or a stopped-service file copy to back up `backend/edusub.db`. Migration tests verify repeatability and preservation of legacy approvals.

## Validation and privacy

- The frontend validates each step; the backend independently checks password length, education, semesters (1–14), experience (0–60), known and distinct subject IDs, and uploaded evidence.
- Files and passwords remain in React memory during registration; no `localStorage` wizard draft is used.
- Reviewers must **not** treat declared subjects, institution, diploma name or study semester as verified teaching eligibility.
- A school administrator must seed the public catalog before subject selection can be completed.
- Use only fictional identities and synthetic documents. Malware scanning and production retention/deletion processes are not complete.
- Existing registered teachers retain their previous flow; education/preference editing after submission was not included in this increment.
- The legacy `/teachers/{id}/approve` endpoint remains for compatibility and is not proof of scoped verification.
- Full browser acceptance testing must be performed before claiming every cross-step scenario is verified.

## Local verification

From the repository root:

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd frontend
npm test -- --run
npm run build
```

For a manual test, register a **new fictional account** and verify that the platform review queue shows its education fields and protected evidence.
