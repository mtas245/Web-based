# EduSub v2 — Final Verification and Reproducibility (HS26)

> **Evidence status:** This checklist was prepared by reviewing the current group repository's README, configuration, seed scripts, API routes, and test runners on 18 December 2026. A complete fresh-install run and the final browser sign-off **have not yet been independently executed**. Mark each check as passed only after a team member actually performs it.

## 1. Fresh installation on Windows (PowerShell)

Prerequisites: Git, Python **3.12**, Node.js (supported by Vite 5), npm, free local ports 8000 and 5173.

```powershell
git clone https://github.com/uAhmet1907/Web-based.git
cd Web-based
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd backend
..\.venv\Scripts\python.exe scripts/seed_demo_schools.py
```

**Initialize both admin roles** in the same `backend/` terminal:

```powershell
..\.venv\Scripts\python.exe scripts/create_local_admin.py
```

- Run once, choose **1 = school administrator**, select a listed school ID, and set a private fictional credential (minimum 12 characters).
- Run again, choose **2 = platform administrator**, and create a second fictional account.
- **Do not commit demo passwords, database files or real teacher evidence.** This script is interactive and the administrator accounts are not automatically created by `git clone`.

**Start the API** from `backend/`:

```powershell
..\.venv\Scripts\python.exe -m uvicorn main:app --reload
```

Check `http://127.0.0.1:8000/health` for `{"status":"ok"}`, then open `http://127.0.0.1:8000/docs`.

### Essential subject-catalog initialization

A fresh database has demo schools but the **public subject catalog is not automatically populated**. Use Swagger UI:

1. Authenticate as the **school administrator** through `POST /api/v1/auth/login` (OAuth2 form credentials; username is the email).
2. Authorize requests with the returned bearer token using Swagger's **Authorize** control.
3. Call `POST /api/v1/subjects/seed` once. It is idempotent and requires the school-admin role.
4. Verify `GET /api/v1/auth/registration-subjects` returns subjects. Without this step, the five-stage teacher-registration subject picker cannot be completed.

### Start the frontend in a **second** terminal, from the repository root

```powershell
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. Vite forwards `/api` to the backend on port 8000.

## 2. Automated verification

Use the repository root (not `backend/`) for the first command:

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd frontend
npm test -- --run
npm run build
```

**Previously team-reported results, 18 December 2026:** backend 91 passed, frontend 32 passed, Vite production build succeeded. These are historical observations, **not rerun results from this guide**. Record final run dates, tool versions, outcomes and warnings before final submission.

### Optional end-to-end Playwright run

From `frontend/` with backend dependencies installed in the root virtual environment:

```powershell
npx playwright install chromium
$env:EDUSUB_PYTHON = (Resolve-Path ..\.venv\Scripts\python.exe).Path
npm run test:e2e
```

The Playwright configuration starts a **disposable test backend** on `127.0.0.1:18000` and Vite on `127.0.0.1:15173`. Keep those ports free. The test server seeds fictional local fixtures into a temporary SQLite database and must not be confused with the normal app database.

## 3. Manual browser acceptance checklist

Perform with **fictional accounts and fake qualification evidence only**. Prefer a clean local/demo database.

| ID | Role(s) | Operation and expected result | Result / evidence |
| --- | --- | --- | --- |
| A1 | All | Application loads; wrong login credentials are rejected | Not yet recorded |
| A2 | Teacher → platform administrator | Complete guided registration, upload fake evidence; reviewer finds pending submission and grants explicit subject/school-level scope | Not yet recorded |
| A3 | School administrator | Create a group of future lessons; it is saved and appears after refresh | Not yet recorded |
| A4 | Verified teacher | Browse cross-school available lessons and submit a partial group application | Not yet recorded |
| A5 | School administrator | Inspect application, offer eligible subset of its selected lessons | Not yet recorded |
| A6 | Teacher | Accept a current offer; confirmed placements and filled lesson states appear after refresh | Not yet recorded |
| A7 | Teacher | Decline a separate offer; no lesson is allocated | Not yet recorded |
| A8 | School administrator → teacher | Reissue a declined/withdrawn offer, inspect history; reject stale `expected_version` | Not yet recorded |
| A9 | School administrator | Cancel an accepted **entirely future** assignment with a reason; audit and eligible reopened lessons appear | Not yet recorded |
| A10 | Wrong school / wrong role | An administrator from another school cannot access or alter another school's protected records; teachers cannot perform school-admin operations | Not yet recorded |
| A11 | Unauthenticated / other user | Protected qualification documents cannot be downloaded without authorization | Not yet recorded |
| A12 | All | Mobile-width forms, navigation and feedback remain usable | Not yet recorded |
| A13 | Deployment | Restart application and verify saved records and protected evidence persist | Not yet recorded |

Capture the observed result, date, test operator and (redacted) screenshots / HTTP statuses if available; **do not replace unexecuted checks with expected outcomes**.

## 4. Docker reproduction alternative

The provided [deployment guide](DEPLOYMENT.md) and [Compose configuration](../compose.yaml) run a single FastAPI worker with compiled React and a persistent named volume. To reproduce locally, generate a new secret, store it in an **untracked** root `.env`, then execute:

```powershell
docker compose up --build -d
docker compose ps
docker compose logs --tail=80 edusub
```

Open `http://localhost:8000/` and `http://localhost:8000/docs`. Confirm `/health` responds and create fictional admin accounts/subjects before testing workflows. Run `docker compose down` **without** `-v` so the volume remains.

Do not expose the plain-HTTP Compose port publicly; a public deployment needs HTTPS and appropriate controls.

## 5. Submission sign-off (three-member team)

| Check | Assigned owner | Evidence required |
| --- | --- | --- |
| Fresh-clone install and independent reproduction | Ugur (with Mert supporting) | Commands actually run, results and any corrective steps |
| Architecture, README and API documentation review | Mert | README links and Swagger/OpenAPI match the implementation |
| Frontend/mobile/visual QA | Ata | Manually observed UI flows across desktop/mobile |
| Recorded group video (maximum 20 minutes) | All; Ata coordinates editing | Accessible video URL inserted into README and tested by another person |
| Final GitHub link in Moodle | Mert coordinates; all check | Lecturer access, correct group repo URL, recorded submission |

Team ownership above is the *planned final-verification allocation*, not an assertion that an individual already executed a task.

## 6. Known constraints and risk register

- No complete clean-install verification by a second team member was supplied at the time this document was created.
- A production-grade malware scanning and retention/deletion policy for sensitive evidence is not complete; use fictional documents.
- Not all complex verification/cancellation browser flows were demonstrated with recorded evidence.
- Automated frontend tests and build do not prove comprehensive accessibility/usability.
- The SQLite Docker deployment is deliberately single-worker; horizontal scaling is outside coursework scope.
- Some startup/test warnings are documented; keep warnings and failures distinguishable.
