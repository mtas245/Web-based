# EduSub v2 — Reissued Partial Offers and Version History

## Purpose and behavior

After a teacher declines an offer (`declined`), or a school withdraws an outstanding offer (`cancelled`), the school administrator may create a new offer for the **same group application**, selecting any eligible, still-open subset of the lessons the teacher originally applied for.

- An accepted (`accepted`) or currently outstanding (`offered`) offer cannot be overwritten or reissued.
- The existing `GroupOffer` row keeps its ID, and its `version` increases on each reissue.
- Before reissuing, the completed version's final state is saved in `GroupOfferHistory`: version number, decision/status, actor, message, offered unit IDs and timestamps.
- Historical versions are not edited. The relevant teacher and school administrator can view previous versions, decisions and the number of lessons offered.
- Only valid, future, open lessons from the original application may be offered. Qualification and timetable-overlap checks still apply at final acceptance.

## Protection against stale responses

Because the offer ID remains unchanged, the frontend submits `expected_version` when accepting or declining:

```json
{"expected_version": 2}
```

If the version has changed, the server returns `409 Conflict` and the user must refresh. Legacy clients may omit the version **only for version 1**; starting with version 2, the version is mandatory.

## Database migration

`2026_11_group_offer_history_v1` additively introduces a `version` column on `groupoffer` with default value 1 and creates `groupofferhistory`. Existing offers, placements and legacy individual requests remain intact, and existing offer IDs are preserved.

Stop the backend and back up the SQLite database before the first startup that applies the migration. It runs during FastAPI startup and is repeatable.

## Boundaries and subsequent changes

- Declined or withdrawn offers can be reissued, but the teacher's original application cannot be expanded through reissuing.
- **Historical context:** At the time this increment was introduced, cancellation of an already accepted assignment was not implemented. It was subsequently added as a separate, reasoned, auditable workflow; see [Confirmed Assignment Cancellation](ACCEPTED-ASSIGNMENT-CANCELLATION.md).
- The history records completed offer versions and the current state, not each individual page view.
- Reissuing an offer must not change already confirmed placements.

## Tests and browser scenario

From the repository root:

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd frontend
npm test -- --run
npm run build
```

Manual scenario: the school offers a lesson, the teacher declines, and the school reissues another originally selected open lesson for the same application. After refreshing, the teacher should see version 2 and the previous decline in the history and may accept version 2. Reissuing an already accepted offer must be rejected.
