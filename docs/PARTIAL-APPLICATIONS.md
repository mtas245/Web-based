# EduSub v2 — Teilbewerbungen auf Unterrichtsgruppen (Phase 2)

This increment adds a persistent, teacher-initiated subset application workflow.
It **does not** approve, offer or fill any lesson.

## Data migration

- New `GroupApplication` table with unique (`group_id`, `teacher_id`). One application per teacher per group in this first version.
- New `GroupApplicationUnit` link table with unique (`application_id`, `unit_id`).
- Tracked additive migration `2026_11_group_applications_v1` in `schema_migrations`.
- Preserves `SubstituteRequest`, legacy `Application`, `AssignmentGroup` and `TeachingUnit` records without modifying or backfilling historical values.
- **Back up SQLite with the backend stopped** before startup after pulling.

## API

- `POST /api/v1/assignment-groups/{group_id}/apply` (teacher): body `{"unit_ids": [3, 5]}`, returns saved application with `status: pending`.
- `GET /api/v1/assignment-groups/applications/my` (teacher): own partial applications and selected unit IDs.
- `GET /api/v1/assignment-groups/applications/school` (school admin): only applications to groups belonging to own school.
- No update, withdrawal, approval or offer endpoint exists yet.

The new teacher UI lists open lesson groups. The teacher checks eligible lessons and submits once.
After submitting, selected units become read-only for that group; the admin UI shows
pending applications per group and the exact units each applicant selected.

## Authoritative server checks

- Only approved teacher accounts with `TeacherVerification.status = verified` and **reviewer-approved** `VerifiedQualification` scopes may submit a new partial application.
- Each selected unit must belong to the target group, be open and future-dated, and match the teacher's explicitly verified subject **and** school level.
- Self-declared preferences, institution and student semester are **never** treated as teaching permission.
- 1–20 unique unit IDs are allowed. Empty, duplicate, foreign-group, expired or unqualified selections are rejected without a partial application.
- Selected lessons for the same teacher cannot overlap each other in one application, even when they have different classes.
- Unique database constraint protects against duplicate applications, including concurrent submissions. A database transaction creates the application and all unit links together.
- V2 rejects legacy-approved teachers without explicit v2 verification scopes; their previous legacy single-request workflow remains unchanged during migration.

## Deferred decisions

Offers, acceptance/decline, partial allocations, confirmed-assignment time conflicts across all schools, reapplying to groups, per-unit withdrawals, application history, and reviewer visibility improvements (showing full teacher name instead of ID) are **not implemented**. The unit stays `open` when someone submits an application.

## Local verification

```powershell
cd C:\Users\Kirta\Web-based\backend
.\.venv\Scripts\python.exe -m pytest -q
cd ..\frontend
npm test
npm run build
```

End-to-end scenario: school admin creates a future group with at least two primary lessons, platform admin verifies test teacher for the selected subject+stage, teacher checks only one of the lessons and submits, teacher sees pending application and school admin sees exactly the selected unit. Attempt another submission or an unqualified unit and verify the server rejects it.
