# EduSub v2 – verifications backend (incremental foundation)

This change introduces explicit review data while preserving the existing single-request workflow. It is intentionally **not yet the complete five-step registration UI**.

## New persisted concepts

- `UserAccountState`: independent `active` / `suspended` state, checked on login and on every authenticated request. Existing users without a row are treated as active during transition.
- `TeacherVerification`: `draft`, `pending_review`, `changes_requested`, `verified`, `rejected`, and `qualified_teacher` / `student`.
- `VerifiedQualification`: platform-issued `subject_id` plus exact `school_level` (`primary` / `kg`) and revocation status. Unlike editable `UserSubject`, these records cannot be created by teachers.
- `VerificationReview`: append-only verification decisions with reviewer ID, time and optional message.
- Existing `User.is_approved` is retained during migration for the legacy single-request interface; a verified review synchronizes it as a compatibility field.

## Versioned migration

`create_db_and_tables()` creates legacy tables, then applies `2026_11_verification_v1` using the `schema_migrations` ledger. It only adds four tables and does **not** automatically grant any qualification to existing accounts. Repeated startups skip completed migration versions.

**Before pulling or starting the backend with an existing `edusub.db`:** back up the SQLite file with the application stopped. The migration test uses a temporary database and checks repeatability and preservation of legacy account values. Restore procedures should be verified before any deployment.

## API

Authenticated teacher:
- `GET /api/v1/verification/me`: own account/review status, own document IDs and verified scopes.
- `POST /api/v1/verification/me/documents`: add private documents (at most three in total) while in draft, changes requested or rejected state.
- `POST /api/v1/verification/me/submit` body `{"teacher_type":"qualified_teacher"}` or `{"teacher_type":"student"}`. Requires previously uploaded evidence.

Platform administrator only:
- `GET /api/v1/verification/pending`: pending reviews.
- `GET /api/v1/verification/{teacher_id}`: selected teacher verification state.
- `POST /api/v1/verification/{teacher_id}/review` with `decision` of `verified`, `changes_requested`, or `rejected`. Approving requires nonempty verified scopes, matching stored subject/stage, and private evidence; changes/rejection require a reason.
- `PATCH /api/v1/verification/accounts/{user_id}/status`: suspend/reactivate a non-platform-admin account.

A teacher with a v2 verification record is denied legacy protected teaching routes unless it is `verified`. For v2-verified accounts, `POST /requests/{id}/apply` additionally requires exact reviewer-verified subject and school level; unverified self-declared subjects do not grant more access.

## Deliberate compatibility limitations / next work

1. The old `PATCH /teachers/{teacher_id}/approve` and `DELETE /teachers/{teacher_id}/reject` routes remain operational **for now** so the existing registration UI and tests remain usable. They will be replaced or strictly retired at controlled cutover. Until then, the legacy approval route still does not require scoped evidence; **do not interpret its `is_approved` value as a v2 qualification**. This is a temporary security boundary, not a completed enforcement rollout.
2. Existing accounts with no `TeacherVerification` record retain legacy `is_approved` behavior; they gain no `VerifiedQualification` records automatically. Once data migration, reviewers and client UI are ready, require verified scopes for *every* teacher before permitting new applications.
3. The single-request model still lacks per-assignment eligibility for students; do not infer legal authorization from having a verified study certificate. Verify applicable local teaching rules before public deployment.
4. Account suspension is effective for requests using current bearer tokens, but the dedicated account-status change audit trail, existing future assignments on suspension, and signed-out token revocation still need implementation.
5. Reviewer decision history is append-only, but v2 verified-scope replacement/revocation history and evidence metadata need further modeling.
6. Current `school_level` values are `primary` and `kg`; grade-level names such as `6a` remain distinct. The legacy request-to-grade mapping must be superseded by the normalized TeachingUnit model.
7. No real qualification documents or personal identity data should be used in the current demo.

Run the full suite from `backend/`: `.\\.venv\\Scripts\\python.exe -m pytest -q`. New tests cover permissions, evidence prerequisite, verified scopes, state transitions, suspension, migration and a forbidden application. Tests are not considered passed until locally executed.
