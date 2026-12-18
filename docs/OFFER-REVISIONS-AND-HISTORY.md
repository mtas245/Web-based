# EduSub v2 — Reissued Partial Offers and Version History

## Purpose and behavior

After a teacher declines an offer (`declined`) or a school withdraws an outstanding offer (`cancelled`), the school administrator can issue another offer for the **same group application**, selecting any eligible, still-open subset of the lessons in the original application.

- Already accepted (`accepted`) and currently outstanding (`offered`) offers cannot be overwritten or reissued.
- The existing `GroupOffer` row retains its ID. Its version increases for each new offer.
- Before a reissue, the final state of the previous version is saved in `GroupOfferHistory`: version number, decision/status, actor, message, offered lesson IDs and timestamps.
- Historical entries remain unchanged. The teacher and responsible school administrator can inspect earlier versions, decisions and numbers of offered lessons.
- Only valid, future, open lessons from the original partial application are eligible. Qualification and timetable-overlap checks remain active at acceptance.

## Protection against stale responses

Because the offer ID remains unchanged, the current frontend sends `expected_version` when accepting or declining:

```json
{"expected_version": 2}
```

If the version has changed, the server responds with `409 Conflict`; the user must refresh. Legacy clients may omit the version **only for version 1**. From version 2 onward, it is required.

## Database migration

Migration `2026_11_group_offer_history_v1` additively adds a `version` column (default 1) to `groupoffer` and creates `groupofferhistory`. Existing offers, placements and legacy individual requests are preserved, including their IDs.

Before the first backend startup with the migration, stop the service and back up SQLite. The migration runs during startup and is repeatable.

## Limitations and later developments

- Reissuing an offer cannot expand the originally selected lessons.
- **Historical note:** At the time this increment was introduced, cancellation of an accepted offer was not supported. A separate reasoned and auditable process was subsequently implemented; see [Confirmed Assignment Cancellation](ACCEPTED-ASSIGNMENT-CANCELLATION.md).
- History contains completed previous versions and the current offer state, not each page view.
- Reissued offers must not modify already confirmed placements.

## Tests and browser scenario

From the repository root:

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd frontend
npm test -- --run
npm run build
```

Manual scenario: the school offers one lesson; the teacher declines. The school then reissues another originally selected eligible lesson for the same application. On refresh, the teacher should see version 2 and the earlier decline, and may accept version 2. Reissuing an accepted offer must be rejected.
