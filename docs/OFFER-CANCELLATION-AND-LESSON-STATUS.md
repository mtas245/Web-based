# EduSub v2 — Lesson Status and Withdrawal of Outstanding Offers

## School administration view

Each lesson in a teaching group displays **Open**, **Filled** or **Closed**. The group includes a coverage summary, such as **1 of 3 lessons filled · 2 open**. Refreshing groups reloads lessons and partial applications, including updates after a teacher accepts an offer.

The offer view identifies the exact lessons offered. The action to **withdraw an outstanding offer** is available only when the offer is `offered`.

## State transition and authorization

`POST /api/v1/assignment-groups/offers/{offer_id}/cancel`

- Only an administrator from the teaching group's own school can withdraw its offer.
- The only permitted transition is `offered -> cancelled`. Already `accepted`, `declined` or `cancelled` offers cannot be withdrawn using this route.
- The implementation uses a SQLite write lock and rechecks the current state. A concurrent acceptance must not be undone after confirmation.
- Existing confirmed `TeachingUnitPlacement` records are not deleted or modified.
- The teacher sees the withdrawn offer as unavailable after refreshing the portal.
- After withdrawal, the school can issue another version for the same original partial application, where permitted; previous offer versions remain in history.

This withdrawal/status feature did not itself require a new database migration. Subsequent offer versioning uses the additive migration `2026_11_group_offer_history_v1`; see [Offer Revisions and History](OFFER-REVISIONS-AND-HISTORY.md).

## Verification

From the repository root:

```powershell
.\.venv\Scripts\python.exe -m pytest backend/tests -q
cd frontend
npm test -- --run
npm run build
```

Manual browser scenario: refresh a group with an already filled lesson and verify the filled status. Create a separate outstanding offer based on a suitable partial application, withdraw it as the school administrator, and confirm the teacher can no longer accept it. An already accepted offer must not be withdrawable through this endpoint; the separate confirmed-assignment cancellation workflow applies instead.
