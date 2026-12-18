# EduSub v2 — React Verification Integration (Historical Increment)

**Historical implementation note:** This document describes the initial React verification screens before the five-stage registration flow was implemented. For the later integrated workflow, see [Five-Stage Guided Teacher Registration](FIVE-STEP-REGISTRATION.md). The older flow created an account first and guided verification after sign-in.

## Teacher flow

1. Register with synthetic demo details via the login page and sign in.
2. Unverified teachers see **“Deine Qualifikation” (“Your Qualification”)** instead of the job listing (original UI label).
3. Choose `Diplomierte Lehrperson` (“Qualified Teacher”) or `Lehramtsstudent/in` (“Student Teacher”) (original UI labels).
4. Upload up to three synthetic PDF/JPG/PNG evidence files, at most 10 MB each. Files are checked in the client for usability but the backend checks again.
5. Submit for review. The status becomes `pending_review`. Uploads are locked during review.
6. If changes are requested, the reviewer message is displayed and evidence can be added before resubmission. If verified, refresh the page to enter the approved teacher dashboard.

Backend permissions are authoritative. A student certificate is not automatically a teaching permit, and scopes are assigned by platform reviewers.

## Platform review

A platform administrator sees pending submissions, downloads their privately stored documents with an authenticated request, chooses precisely verified subject/school-level scopes and confirms an explicit decision. Changes requested/rejection require a reason. The old one-click boolean approval button is intentionally absent from this frontend screen.

## Limitations at the time of this increment

- Legacy `/teachers/{id}/approve` still exists in the backend during compatibility transition; its removal is a separate security cutover.
- Existing approved legacy teachers still go directly to the legacy dashboard; scope checks are applied to v2-verified teacher applications, while full enforcement across historical accounts remains to be completed.
- No collected education details beyond teacher/student type, no degree/institution/study year, and no completion of the planned five-step onboarding.
- No reviewer audit-history UI, no live notifications, and no document replacement/removal controls yet.
- Qualification labels in the teacher screen currently use subject IDs; richer subject names will be added with the unified registration flow.
- Existing browser end-to-end tests may need updating because the platform reviewer UI deliberately replaced the legacy boolean approval action.
- Use **synthetic files only** in development. Document safety scanning and production retention policies are not complete.

## Local verification

After pulling the feature branch:

```powershell
cd C:\Users\Kirta\Web-based\frontend
npm test
npm run build
```

Start both backend and frontend to test the real browser flow. Open `http://127.0.0.1:5173`; register a synthetic account, upload a fake proof, submit it, sign in as the platform administrator in a separate browser session, review and grant only a verified subject and level, and refresh the teacher dashboard.

**Historical test note:** At the time of this increment, this UI had not yet been executed in the user's environment; 36 backend tests had passed in the prior step. This is not a statement about the final release. Consult the root README for the latest reported verification.
