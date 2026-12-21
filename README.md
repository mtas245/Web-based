# EduSub — Substitute Teacher Coordination Platform

> FHNW School of Business · Web-based Applications · HS26 · Group coursework prototype  
> **Current implementation and verification snapshot: 18 December 2026**  
> **Live demonstration:** https://web-based-production.up.railway.app/

EduSub helps participating schools coordinate substitute teaching. School administrators publish vacancies and groups of lessons; qualified substitute teachers apply for suitable work, and schools make explicit offers. A platform administrator manages qualification verification. This is a **coursework demonstration**, not a production-ready service for real educational or personal data.

**Source control:** EduSub was integrated into the [group repository](https://github.com/uAhmet1907/Web-based) through [pull request #2](https://github.com/uAhmet1907/Web-based/pull/2), merged on 18 December 2026. Development took place in the [mtas245 fork](https://github.com/mtas245/Web-based); subsequent documentation refinements are maintained separately.

## Current scope and user roles

| Role | Main supported workflows |
| --- | --- |
| **Teacher** | Five-stage guided registration, qualification evidence submission, teacher dashboard, browse individual substitute requests and teaching groups, apply to an eligible subset of lessons, view applications and offers, accept/decline school offers. |
| **School administrator** | School-scoped dashboard, create/manage individual requests and multi-lesson teaching groups, inspect applications, offer a subset of requested lessons, track pending/accepted/declined offers, cancel a confirmed assignment with a reason and reopen its lessons where permitted. |
| **Platform administrator** | Review teacher qualifications and evidence, grant or reject explicitly scoped subject/education-level qualifications, administer relevant school/verification records through the platform portal. |

**Teaching groups:** A group contains one or more lessons. Teachers can apply for selected eligible lessons; a school can offer a subset of the applied lessons. Offer revisions and decisions remain represented as history. Backend business rules govern school isolation, overlapping lessons, stale decisions, accepted allocations and cancellation; the UI cannot override these rules.

**User experience:** Distinct role-based desktop and responsive portals, dashboard metrics that link to filtered views, understandable validation and error messages, and inline confirmation for consequential cancellation actions. Desktop, 768 px tablet and 390 px mobile layouts have been visually reviewed across the relevant portals; these visual checks are **not** an accessibility audit or exhaustive end-to-end test.

## Technology and architecture

| Layer | Implementation |
| --- | --- |
| Frontend | React 18, Vite 5, JavaScript, CSS |
| API | Python 3.12, FastAPI, Pydantic, OpenAPI |
| Domain and data | SQLModel, SQLite; routers, schemas, services and models separated in `backend/` |
| Identity and authorization | Password hashing, JWT access tokens, role- and school-scoped backend authorization |
| Deployment | Multi-stage Docker build; FastAPI serves the compiled React app and `/api/v1/*` on the **same origin**; Railway hosts the demonstration |

The runtime's OpenAPI specification is exposed at `/openapi.json` and its interactive API reference at `/docs`. Treat these as the current API contracts, rather than early milestone payload sketches below.

### Data persistence and security boundaries

- Production runs with `EDUSUB_ENV=production` and a stable secret supplied as `EDUSUB_JWT_SECRET_KEY` (at least 32 UTF-8 bytes). The application refuses to start in non-development mode without this secret.
- `EDUSUB_DATA_DIR=/data` places SQLite data, private uploaded qualification documents and profile images under the persistent deployment volume. **Keep one application instance/worker with this SQLite deployment**; scaling needs a different persistence strategy.
- Qualification documents are **not mounted as public static assets**. Authenticated API endpoints enforce document access. Profile pictures are separately served as public assets.
- Do **not** commit or submit credentials, live databases, private documents, API tokens or `.env` files. Public demo accounts and uploads must use fictional data.
- This coursework prototype has not undergone a full privacy, security, accessibility or penetration-test review.

For Docker commands, persistent storage, account bootstrapping, backups and HTTPS guidance, see [Deployment guide](docs/DEPLOYMENT.md).

## Run locally

Prerequisites: Python **3.12**, Node.js/npm, and Git. Use two terminals opened in the repository root.

**Terminal A — API:**

```powershell
py -3.12 -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend\requirements.txt
cd backend
..\.venv\Scripts\python.exe -m uvicorn main:app --reload
```

The local API is at `http://127.0.0.1:8000`; Swagger UI is `http://127.0.0.1:8000/docs`. Without the `EDUSUB_DATA_DIR` override, the local SQLite database is relative to the backend working directory. For local test administration, `backend/scripts/create_local_admin.py` can bootstrap a fictional admin account; see the deployment guide for isolated Docker/demo setup.

**Terminal B — React/Vite:**

```powershell
cd frontend
npm ci
npm run dev
```

Open `http://127.0.0.1:5173`. The API's development CORS configuration allows this origin. The production Docker build instead serves both layers from the same origin; see [Deployment guide](docs/DEPLOYMENT.md).

## Automated verification

Run the tests from the repository root (after installing the dependencies above):

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd frontend
npm test -- --run
npm run build
```

**Locally reported verification — 18 December 2026, Windows / Python 3.12:**

| Check | Observed result |
| --- | --- |
| Backend pytest | **91 passed**, 0 failed; 584 warnings, primarily deprecations and the expected local development-only JWT-secret warning |
| Frontend Node tests | **32 passed**, 0 failed |
| Frontend production Vite build | **Succeeded** (57 modules transformed) |
| Total automated tests in these two runs | **123 passed**, 0 failed |

These are **local test results**, not claims of passing CI or complete browser E2E coverage. The mobile/tablet UI was inspected manually. Remaining manual coverage: a populated platform-admin qualification-review form and the in-page cancellation form on an accepted assignment. A successful build and unit/API tests do not prove those flows were exercised end-to-end.

## Demonstration walkthrough

1. Sign in as a fictional **platform administrator** and show qualification verification and scoped approvals (if review fixtures are available).
2. Sign in as a **school administrator**: open the dashboard, create/view a teaching group with multiple lessons, and inspect incoming applications.
3. Sign in as a qualified **teacher**: browse available lessons, apply for a subset and inspect application status.
4. Return to the school account: make a subset offer; switch back to the teacher account to accept or decline it.
5. Show the resulting lesson statuses, offer history and school-scoped visibility. If a confirmed assignment is available, demonstrate reasoned cancellation only on an intentionally disposable fictional fixture.
6. Briefly show the responsive role portals and explain that the backend owns validation and authorization.

**Do not** use or alter live demo records destructively unless they were created for that demonstration.

## Project documentation and milestone evidence

- [Milestone 1–2: design, API and backend evidence](docs/MILESTONE-1-2.md)
- [Milestone 3: frontend/API integration and browser checks](docs/MILESTONE-3.md)
- [Historical milestone README](docs/HISTORICAL-README.md) — preserved October–November design drafts, original planning and test history.
- [UI wireframes](docs/UI-WIREFRAMES.md)
- [Current system architecture diagram](docs/SYSTEM-ARCHITECTURE.md)
- [Current relational data model / ER diagrams](docs/DATA-MODEL.md)
- [Frontend design decisions](docs/FRONTEND-DECISIONS.md)
- [Cross-school architecture](docs/MULTI-SCHOOL-ARCHITECTURE.md)
- [Teaching groups](docs/TEACHING-UNIT-GROUPS.md)
- [Five-stage teacher registration](docs/FIVE-STEP-REGISTRATION.md)
- [Partial applications](docs/PARTIAL-APPLICATIONS.md)
- [Partial offers](docs/PARTIAL-OFFERS.md)
- [Offer revisions and history](docs/OFFER-REVISIONS-AND-HISTORY.md)
- [Confirmed assignment cancellation](docs/ACCEPTED-ASSIGNMENT-CANCELLATION.md)
- [Deployment, persistence and local Docker guide](docs/DEPLOYMENT.md)
- [Final verification and clean-install checklist](docs/FINAL-VERIFICATION.md)

**Important:** The milestone documents reflect implementation at the dates recorded. For the current REST API contract, use the running FastAPI `/docs` and `/openapi.json`; for current functionality and limitations, use the sections above.

## Recorded group video presentation

**Recording:** **https://www.dropbox.com/scl/fi/r868slka060zt2zl851br/EduSub_Web_Based.mp4?rlkey=3qkk36z7wg704089velh8omf0&st=vgyv1h52&dl=0**.

The final submission includes a **prerecorded group presentation**, not a live presentation. The recording should follow the milestones, explain the problem, design and key implementation decisions, demonstrate the application with fictional accounts, and briefly cover testing, limitations and individual contributions. The team must confirm that the lecturer can open the link without requesting access.

## Team and responsibilities

EduSub is a **three-member** FHNW Web-based Applications HS26 group project; there is **no fourth group member**. The following is the team's agreed allocation of responsibilities for the final submission. Any retrospective claims about implementation work must reflect contributions actually performed.

| Team member | Primary responsibility | Areas of responsibility |
| --- | --- | --- |
| **Mert Kirtas** | Project Coordination & Technical Architecture | Project coordination, system architecture, backend/frontend integration, technical decisions, GitHub management and project documentation. |
| **Ugur Ahmet Iyidogan** | Backend, API & Quality Assurance | Business logic, REST API, database design, data persistence, authentication, authorization, testing and validation. |
| **Ata Erduran** | Frontend Development & UI/UX Design | User interface design, user experience, wireframes, React frontend, responsive layouts, navigation, usability and visual consistency. |

### Final submission task ownership

- **Mert:** Final README, architecture documentation, repository integration and submission coordination.
- **Ugur:** API/database documentation, test verification, security checks and independent local reproducibility review.
- **Ata:** UI/UX documentation, frontend usability review, visual consistency and recorded video editing.
- **Shared responsibility:** Final verification, presentation content, design discussions, integration review and quality assurance.

These are agreed responsibilities, not independent proof of completed individual coding contributions. The team should review this table before submission to ensure it accurately represents actual work.

## Final submission readiness

- [x ] Verify a fresh local setup by a second team member, including demo account/subject bootstrap.
- [ x] Re-run backend tests, frontend tests and the production build at the final submission commit.
- [ x] Confirm the final **recorded video presentation** is no longer than 20 minutes, accessible to the lecturer and linked above.
- [ x] Check actual individual contributions against the agreed team ownership above.
- [ x] Verify the lecturer can access the GitHub group repository and submit its link in Moodle.

**Known limitations:** This is a coursework prototype, not a production-certified staffing platform. It requires fictional demo identities and documents; malware scanning, data-retention policy, exhaustive accessibility review and some complex browser acceptance scenarios remain incomplete. SQLite deployment is designed for a single backend instance/worker.
