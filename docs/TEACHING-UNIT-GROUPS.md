# EduSub v2 — Teaching Groups and Lessons (Phase 1)

**Historical implementation note (Phase 1):** This document records the initial data model and group creation/listing phase. Partial applications, offers and acceptance were implemented in later phases; see [Partial Applications](PARTIAL-APPLICATIONS.md) and [Partial Offers](PARTIAL-OFFERS.md).

## What is implemented

- New `AssignmentGroup` table, school-owned (`school_id`, creator ID, title, optional note, open/closed status).
- New `TeachingUnit` table: ordered lesson inside a group, **explicit date, start time, end time**, grade, subject, optional note and status.
- Existing `SubstituteRequest` and `Application` tables remain intact. No automatic conversion or fabricated time is performed.
- New versioned migration `2026_11_teaching_units_v1`, recorded in `schema_migrations`; creates tables only and is safe to repeat.
- School admin CRUD slice: create, list own groups, read own group and close an open group (all open units close as well). School B cannot fetch or close School A's group.
- Verified/legacy-approved teachers can view an **unfiltered read-only cross-school list** of groups with future, open units. There is no apply button until the next phase. Do not interpret discovery as an eligibility decision.
- Responsive admin lesson-group editor and teacher preview, leaving old single-request forms and applications available.

## Endpoints

- `POST /api/v1/assignment-groups/` – school admin only. JSON object with `title`, optional `note`, and `units` (1–20).
- `GET /api/v1/assignment-groups/` – school admin only, own school.
- `GET /api/v1/assignment-groups/open` – authenticated approved teacher only, open groups with future lesson start times, read-only.
- `GET /api/v1/assignment-groups/{group_id}` – school admin only, own school.
- `PATCH /api/v1/assignment-groups/{group_id}/close` – school admin only, own school; closing is irreversible through the current API.

Example request (use valid IDs from `GET /api/v1/subjects/` and a future date):

```json
{
  "title": "Tuesday Morning Substitute Assignment",
  "note": "Classroom on site",
  "units": [
    {"date":"2099-12-01","grade_level":"3a","subject_id":1,"start_time":"08:00","end_time":"08:45","note":"Mathematics"},
    {"date":"2099-12-01","grade_level":"3a","subject_id":1,"start_time":"09:00","end_time":"09:45"},
    {"date":"2099-12-01","grade_level":"4b","subject_id":1,"start_time":"10:15","end_time":"11:00"}
  ]
}
```

## Validation

- A group needs 1–20 lessons and a nonempty title.
- Lessons require a nonpast date, explicit start/end times, end later than start, and a known grade/subject with compatible school level (KG or primary).
- Lessons for the **same class and date** may not overlap inside one group. Different classes may run concurrently.
- This is not yet a global conflict detector between groups or confirmed assignments.
- School administrators can close, but do not yet edit, individual groups after creation. This will require versioned change history once partial applications exist.

## Migration / rollout

**Back up `backend/edusub.db` with the backend stopped** before pulling and restarting; the additive migration runs at backend startup. It preserves existing single requests and applications, and it never guesses missing legacy lesson times. Do not apply this directly to production without a tested backup/restore procedure.

Tests cover authorization, school isolation, invalid lesson times/overlaps, atomic creation, closing, and migration repeatability. This statement reflects the original phase documentation, not the final submission test results. See the root README for the latest reported verification.

## Next phase

Create `TeachingUnitApplication` capturing a teacher's **subset** of units, enforce per-unit qualification eligibility (subject **and grade scope**, including differences for students), and make offers/acceptance time-window conflict-safe. Existing single-request application behavior stays unchanged until controlled cutover.
