# CampuFix — Implementation Status

## Current Project Status

Status: IN PROGRESS

Current phase: P05 — Authorization and Security

Last completed phase: P04 — Email and Account Lifecycle

Last verified commit: Pending

## Phase Tracking

| Phase | Name | Status |
|---|---|---|
| P01 | Project Foundation | COMPLETE |
| P02 | Supabase and Database | COMPLETE |
| P03 | Authentication Foundation | COMPLETE |
| P04 | Email and Account Lifecycle | COMPLETE |
| P05 | Authorization and Security | NOT STARTED |
| P06 | Reference Data | NOT STARTED |
| P07 | Maintenance Requests | NOT STARTED |
| P08 | Request Workflow | NOT STARTED |
| P09 | Frontend API Integration | NOT STARTED |
| P10 | End-to-End Verification | NOT STARTED |

Allowed statuses:
- NOT STARTED
- IN PROGRESS
- BLOCKED
- COMPLETE

## Completion Rules

A phase is COMPLETE only after its acceptance criteria are met.

Compilation alone is not sufficient.

Record actual test results, including manual functional tests.

## Latest Checkpoint

Date: 2026-11-03
Current phase: P05 — Authorization and Security (NOT STARTED)
Last completed phase: P04 — Email and Account Lifecycle
Commit: Pending
Implemented (P04):
- Prisma `Invitation` model + migration `20261103000000_invitations` (applied to live Supabase DB). Only a SHA-256 token hash is stored.
- Technician invitations (`backend/src/modules/invitations/`): `POST /api/v1/admin/invitations` (ADMIN only, role forced to TECHNICIAN, no role input), `GET /api/v1/auth/invitations/validate`, `POST /api/v1/auth/invitations/accept` (invitee sets own password; single-use atomic claim; expiry via `INVITATION_TTL_HOURS`, default 72h; resend revokes older pending invites; audit log entries without secrets).
- Minimal `requireRole` middleware (`middleware/authorize.ts`); P05 will extend authorization.
- SMTP mailer (`modules/email/email.service.ts`, nodemailer, env-configured `SMTP_*`). Gmail SMTP (smtp.gmail.com:465, app password) is now configured in backend/.env (git-ignored) and verified. If delivery fails or SMTP is unset, non-production responses include `inviteUrl` for manual sharing.
- Password recovery: `POST /api/v1/auth/forgot-password` via Supabase `resetPasswordForEmail` with a generic response (no account enumeration).
- Email verification compatibility: `EMAIL_VERIFICATION_REQUIRED` (default false). When true the MVP auto-confirm fallback in registration is disabled.
- Admin seed: `npm run seed:admin -- --confirm <ADMIN_SEED_SECRET>` (`modules/admin/admin-seed.service.ts`, `scripts/seed-admin.ts`). Requires `ADMIN_SEED_SECRET` (>=16 chars) + matching confirmation, `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD` (>=12 chars); idempotent; never promotes existing non-admin accounts; prints no secrets.
- Request logger now strips query strings so invitation tokens are never logged.
- Docs updated: API_CONTRACT.md, openapi.yaml, DATABASE_SCHEMA.md, DEVELOPMENT_GUIDE.md, .env.example.

Automated tests:
- Backend Vitest: 37/37 passing in 4 files (P01-P03 suites unchanged + new `tests/lifecycle.test.ts`, 16 tests): seed (short/missing secret, wrong confirm, missing/weak password, first-admin creation against live Supabase + DB, no duplicate admin, existing admin), recovery (generic 200, 400 on bad input), invitations (401 unauthenticated, 403 student and technician, 400 bad email / role injection, 409 existing account, token hash storage + mail sent, invalid token 400, expired 410, full accept flow + login as TECHNICIAN, single-use, resend revokes old, weak password 400, public register still blocked for ADMIN/TECHNICIAN).
- `tsc --noEmit` and `tsc` build: passed.
- `npm run seed:admin` without `--confirm`: refused with a clear message (verified).

Manual tests: password recovery email received with a real address (owner-verified, 2026-11-03); live Supabase Auth + PostgreSQL were exercised through the automated suite (user creation, login with invited credentials, cleanup). Frontend not changed in this phase.

Security checks: invitations admin-only (backend-enforced); role comes from trusted invitation record; raw tokens never stored or logged; privileged public registration still returns 403; seed requires secrets and never hardcodes/prints passwords.

Known issues / limitations:
- SMTP update (2026-11-03): Gmail SMTP verified (`transporter.verify()` OK) and a real test email was delivered to the sender mailbox via `sendEmail`. Tests stub the transport for fake addresses so no mail goes to `@campufix.test`. Gmail free accounts have a daily sending cap (~500/day) and need an app password; rotate that password if it was shared. Real invitation emails to external invitees were not exercised end-to-end. Original note: configure `SMTP_*` (e.g. Brevo free tier or Gmail app password) to enable; provider limits/terms must be verified by the owner before use.
- Supabase verification and recovery emails: custom Gmail SMTP configured in the Supabase dashboard (owner-reported; Gmail's ~500/day cap applies). Manual test (2026-11-03, performed by the project owner): password recovery via POST /api/v1/auth/forgot-password was tried with a real email address and the Supabase reset-password email was received. Signup email: the owner registered a new account with a real email address (2026-11-03) and received an email from Supabase after signup (owner-verified). Clicking the confirmation link opened http://localhost:3000 with an error (Supabase Site URL still at its default; fix = set Site URL/Redirect URLs in the dashboard, and signup now passes emailRedirectTo=APP_BASE_URL; re-test pending). Enforcing verification (EMAIL_VERIFICATION_REQUIRED=true) has NOT been tested. The owner reports the Supabase project has custom SMTP (Gmail) configured under Auth > SMTP (owner-reported; not independently verified by the agent), so Supabase auth emails no longer depend on the default rate-limited SMTP. Email verification is deferred per DECISIONS.md (`EMAIL_VERIFICATION_REQUIRED=false`); the architecture is compatible with enabling it.
- Frontend pages for `/accept-invitation` and `/reset-password` do not exist yet (to be covered in P09 Frontend API Integration); the backend API is ready.
- `npm audit` reports 4 high-severity advisories in existing dependencies (not investigated).

Next action: P05 — Authorization and Security.