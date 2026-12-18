# EduSub v2 — Controlled Cancellation of Confirmed Assignments

This workflow is **separate** from withdrawing an outstanding offer.

## Business rules

- Only an administrator of the school that owns the assignment can cancel it.
- Only accepted offers (`accepted`) consisting **entirely of future lessons** can be cancelled.
- Cancellation affects **all** lessons in the accepted offer; individual lessons cannot be cancelled separately through this operation.
- A reason of **10–1,000 characters** is required.
- Within a database transaction, existing placements are removed, lessons are reopened if the group is still open, and an immutable audit record is stored.
- The offer moves to `assignment_cancelled`. It cannot be accepted again or replaced through the existing offer-versioning workflow.
- Earlier offer versions remain available; both teacher and school can view the cancellation reason.
- Audit records contain the offer ID, school administrator, teacher, affected lessons, reason and timestamp. The history is not silently deleted.

## API

`POST /api/v1/assignment-groups/offers/{offer_id}/cancel-accepted`

Example body:

```json
{"reason":"Cancellation due to a change in the teaching schedule"}
```

- **200:** updated `GroupOfferRead`, including `assignment_cancellation`.
- **401:** unauthenticated; **403:** incorrect role; **404:** non-existent or other-school resource; **409:** invalid state, past lessons or conflict; **422:** invalid reason.

## Database migration

The additive migration `2026_12_accepted_assignment_cancellation_v1` creates `acceptedassignmentcancellation`. It runs at backend startup and does not change already confirmed assignments.

## Local verification

**Stop the backend and back up the local SQLite database before introducing schema changes.** The current test commands, from the repository root, are:

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd frontend
npm test -- --run
npm run build
```

For a manual browser test, use only a disposable fictional group with an accepted future lesson. Cancel as the school's administrator, enter a reason and refresh: the lesson should be open again if its group remains open. Refresh as the teacher to inspect the cancelled offer and reason. A second cancellation must be rejected.

**Limitations:** This does not send an automatic email notification; the teacher sees the change after refreshing the portal. The frontend may display the cancellation action for an already elapsed assignment, but the backend rejects that request with HTTP 409.
