# EduSub v2 — Partial Offers, Acceptance and Confirmed Assignments (Phase 3)

**Historical implementation note (Phase 3):** This document describes the original lesson-level offer implementation. Later increments added offer revisions and controlled cancellation of accepted assignments; see [Offer Revisions and History](OFFER-REVISIONS-AND-HISTORY.md) and [Confirmed Assignment Cancellation](ACCEPTED-ASSIGNMENT-CANCELLATION.md). No legacy
`SubstituteRequest` or `Application` is migrated or rewritten.

## Process

1. A verified teacher submits a group application selecting specific lessons.
2. **Only an administrator at the group's own school** offers a nonempty subset
   of *those exact applied-for lessons*. An offer is initially `offered`; its
   units remain `open`. Each application has one current offer record; after a decline or cancellation, schools can issue a new numbered version with an immutable historical snapshot.
3. The teacher sees the offer with its lesson details and chooses **accept**
   or **decline**. Only the correct teacher may respond.
4. Decline marks the offer `declined` and does not allocate anything.
5. Acceptance checks future/open lessons, the teacher's currently verified
   subject+stage scopes and **confirmed time overlap across all schools**.
   If valid, it creates `TeachingUnitPlacement` rows, sets the offered
   lessons to `filled` and marks the offer `accepted` in one transaction.
6. Any other still-outstanding offer containing a newly assigned unit
   becomes `cancelled`, to avoid a misleading stale acceptance action.

Offers never automatically approve applications, and pending applications
do not fill lessons. A school may offer fewer lessons than were applied for.

## Schema / migration

New tables:

- `GroupOffer`: application ID, group ID, teacher ID, school administrator
  who created it, response state, optional message, timestamps.
- `GroupOfferUnit`: precise offered subset.
- `TeachingUnitPlacement`: confirmed assignments with a unique DB
  constraint on `unit_id` (prevents double awards).

Migration `2026_11_group_offers_v1` creates these tables only and records
its version in `schema_migrations`. It is repeatable. Existing teacher
accounts, original single requests, group applications and assignments remain
intact.

**Stop FastAPI and back up `backend/edusub.db` before pulling and restarting.**

## REST endpoints

- `POST /api/v1/assignment-groups/applications/{application_id}/offer`
  school admin only. Body `{"unit_ids":[1,2],"note":"Please confirm"}`.
- `GET /api/v1/assignment-groups/offers/school` admin: own school's offers.
- `GET /api/v1/assignment-groups/offers/my` teacher: own offers with
  complete lesson details even after filled/closed.
- `POST /api/v1/assignment-groups/offers/{offer_id}/accept` teacher.
- `POST /api/v1/assignment-groups/offers/{offer_id}/decline` teacher.

Both accept/decline endpoints are single-use state transitions. Repeating
a response results in 409.

## Conflict handling

The acceptance transaction first **flushes a write** to the offer status,
acquiring SQLite's single-writer lock before re-reading placements and
checking overlaps. A unique `unit_id` placement constraint provides a
second DB-level double-award defense. Conflicts roll back the entire offer
acceptance and leave it offered (except offers correctly cancelled by another
completed allocation).

The server rejects: unavailable lesson, closed group, expired start time,
revoked/missing qualification, overlapping units within the offer,
confirmed v2 units (any school), and confirmed legacy single-request
assignments **when their time ranges are known**.

Important limitation: a legacy approved single request with no time_slot
cannot be checked for a precise time collision. This needs a policy before
production cutover. Deployment to other database engines requires a reviewed
row-lock/transaction implementation; the current serialized acceptance
is specifically designed for SQLite.

## Scope open at the time of Phase 3

- Application withdrawal or amendment; accepting outdated offer versions is rejected. Confirmed offers remain immutable.
- At the time, explicit administrator cancellation of an accepted assignment was not implemented; a controlled cancellation process was subsequently added. Reassignment remains subject to the current workflow and eligibility rules.
- Offer expiry reminders, schedule calendar, collision checks with external
  calendars, availability preferences.
- Multi-user concurrency/load tests and production database hardening.
- Comprehensive design polish, including the noted horizontal scrolling in
  the subject selection.

## Local checks

```powershell
cd C:\Users\Kirta\Web-based\backend
.\.venv\Scripts\python.exe -m pytest -q
cd ..\frontend
npm test
npm run build
```

Browser workflow: the school administrator selects a subset from an existing
pending group application, submits an offer; the teacher refreshes **My
teaching offers**, accepts; the school refreshes and sees `Accepted`,
and the group marks only those selected units `filled`. Try a second offer
for the same unit using another teacher to confirm that it is cancelled, and
test declining a separate offer does not fill lessons.
