# CampuFix — Phase 0 final evidence and blocker resolution

Scope: frozen Beta 1.0, repository-only remediation and read-only production metadata. This document is a review artifact, **not** production approval. No production mutations, migrations, account operations, merges, or Jira changes.

## 0. CI provenance

GitHub Actions run [42088703122](https://github.com/nexora-CampuFix/CampuFix/actions/runs/42088703122) completed successfully at `06e58d091e614f359de8ca63bf637c714eaa9eb4`. This is the direct parent of `6fc135aef34011512fc103537ac311a88d6a809a`; the only later change was adding `docs/PHASE0_PO_REVIEW_HANDOFF.md`. A subsequent GitHub Actions run [42088785426](https://github.com/nexora-CampuFix/CampuFix/actions/runs/42088785426) also passed at documentation-only HEAD `6fc135aef34011512fc103537ac311a88d6a809a`. After the targeted bootstrap changes, run [42089357449](https://github.com/nexora-CampuFix/CampuFix/actions/runs/42089357449) passed at code commit `67dac850ba55c656e97c6b35a18d62999a4d3989`: backend/frontend `npm ci`, backend `prisma generate`, both `typecheck`, both `build`, and six explicitly selected database-independent Vitest files. Subsequent commits add this evidence document only. This is not real database/Auth integration verification.

## Gate 0A — Migration provenance and recoverability: BLOCKED

- Live `public._prisma_migrations` (read-only inspection): `20261102000000_init` checksum `3dccb437b8787acf8ae66087fde80c75b8507b925d6b91f5cd8cf08cbe77ccb0`; `20261103000000_invitations` checksum `673d25f12a09cabb6fd0afb20332c187c257386d2b20bce4526e2c78c0e6db53`, completed 2026-11-03 14:38:51 UTC.
- GitHub history search for `backend/prisma/migrations/20261103000000_invitations/migration.sql` on backend returned one introducing commit `f380a04986cfdab46210ef150d05f0e686773e63`. The `backend`, `testing`, and remediation branch trees all reference the same invitation SQL blob `73841c9d39f1ea16b00aff67931ae91652810c74`. `main` and `frontend` have no migrations. No independently verified original applied SQL was recovered. A matching table structure is not proof of matching historical SQL.
- Supabase organization plan: `free`; development branches: none. `list_migrations` for Supabase-managed migrations returned none (separate from the two Prisma migrations). PostgreSQL reports WAL archive_mode=on, but this **does not prove an accessible, restorable backup or PITR entitlement**. No backup inventory, snapshot download, retention or isolated restore evidence was available through connected tools.
- Safe recovery: obtain the SQL originally applied on Nov 3 from original developer workstation, CI artifact, pre-deployment zip, database deployment log, or a verified archived commit; hash the exact bytes and compare to live checksum without rewriting either. Export a verified current logical backup and validate its contents and restore to disposable Postgres; separately obtain a provider-confirmed snapshot/PITR inventory if available. Keep historical migration immutable until evidence is reconciled. Do not run Prisma resolve or alter checksums to silence drift. Any remediation migration must be additive and isolated-tested.

## Gate 0B — Identity and bootstrap: CONDITIONAL

- `getOrCreateProfileForAuthUser` resolves by exact Auth ID first and rejects an email-only match with `409 IDENTITY_RECONCILIATION_REQUIRED`, including precreated profiles with no verified binding. No login-side email relinking is allowed.
- The trusted `seed-admin` CLI calls `seedInitialAdmin`; no separate bootstrap bypass was found in that CLI. The service checks the durable singleton state in a transaction under PostgreSQL advisory lock; `CLAIMED` blocks retries, `COMPLETED` blocks all future bootstrap, even after all Admins disappear. Existing installations with non-admin profiles fail closed. The CLI now distinguishes permanent disablement from the presence of an Admin.
- An Auth-create failure leaves `CLAIMED`; a profile-write failure after Auth creation also leaves `CLAIMED`. No automatic deletion, second Auth creation, or public recovery endpoint. Privileged recovery procedure: capture incident ID and timestamp; inspect Auth and profile records using trusted operator access; reconcile verified Auth ID, profile and audit log; preserve singleton evidence; record independent approval; never reset eligibility merely because Admin count is zero.
- Isolated mock tests exercise the state machine, concurrent callers, Auth failure and SQL profile failure. **They do not prove real PostgreSQL locking, real Supabase Auth partial-failure handling, transaction isolation, or operator recovery.** A disposable PostgreSQL and isolated Supabase Auth integration test remains required.
- Live profiles: 3 ACTIVE `STUDENT_STAFF`, 0 ADMIN; all 3 SQL profiles have non-null `auth_user_id`. This does not establish the identities of the earlier-reported unmatched Auth users. No roles or Auth IDs were changed.

## Gate 0C — Historical category/role/data reconciliation: CONDITIONAL

Read-only live category mapping, preserving UUIDs and all existing request foreign keys:

| Existing category (UUID) | Approved Beta category | Disposition |
| --- | --- | --- |
| Electrical (`f632a914-98c8-42ac-8390-288feb1149a5`) | Electrical & Lighting | Semantically compatible; propose rename in future reviewed migration, preserve UUID; 1 historical request |
| Furniture & Fixtures (`8f8b3ea9-1930-47f6-884e-0b2c55af59d6`) | Furniture & Fixtures | Exact; preserve UUID |
| General Maintenance (`c512c6d3-06da-4916-aebf-fd077054f4a0`) | Unresolved: Building & Facilities / Cleaning & Sanitation / Other | Ambiguous: propose deactivate for **new selection only**, after PO review; preserve row/UUID |
| HVAC (`6812d2ef-d41e-4306-8e7f-26d3313378f8`) | Heating & Cooling | Semantically compatible; propose rename, preserve UUID |
| Plumbing (`e4326eea-6c16-48d2-9c5c-3acc83db7d11`) | Plumbing & Water | Semantically compatible; propose rename, preserve UUID |

The other approved categories `Classroom IT & AV`, `Building & Facilities`, `Cleaning & Sanitation`, and `Other` need distinct new records with fresh IDs; no existing row may be silently reused. The proposed ambiguous-category deactivation is **not applied**: live `General Maintenance` is still active.

Roles: all three historical `STUDENT_STAFF` accounts require independently verified student/staff classification. Introduce new roles and a staged mapping mechanism only after evidence, maintain original role provenance and audit trail; never infer from email or request history. For unresolved identities, block privileged migration or use a neutral legacy role until classified, with PO-approved behavior.

Live historical requests: 1 SUBMITTED request with NULL priority and NULL building. Preserve both NULLs as unknown historical facts. New requests must require a building and default MEDIUM. Do not auto-map historical CLOSED→RESOLVED or URGENT→HIGH; preserve enum and status history. No corrective data migration is justified yet.

## Gate 0D — Runtime security and remaining Beta design: CONDITIONAL

**Actual observed SQL connection is inspection only:** `current_user=postgres`, `session_user=postgres`, `application_name=mgmt-api`, `rolbypassrls=true`. This is Supabase's privileged management inspection connection, **not evidence of the deployed backend's connection role**. The Prisma schema uses `DATABASE_URL` and `DIRECT_URL`, but deployed runtime connection settings and role remain unverified; validate through an authorized read-only query executed in the actual backend runtime context, never by printing credentials.

- All 12 current public tables have RLS enabled, no `FORCE ROW LEVEL SECURITY`, and no policies in `pg_policies`. `anon` and `authenticated` have SELECT table privileges, but RLS without policies denies normal row access; bypass roles are not protected by this mechanism.
- `public.rls_auto_enable()` is `SECURITY DEFINER`, owned by postgres, with EXECUTE permitted to `anon` and `authenticated`. It is an event-trigger function, so direct invocation is not equivalent to an ordinary RPC function; nevertheless public EXECUTE exposure is unnecessary risk and needs separate security review. No grants/functions were changed.
- **Permanent requester lock:** store irreversible `first_approved_at` and `first_assigned_at` (or equivalent event rows) in a migration; editing, cancelling and attachment mutation must use a single transactional compare-and-set checking both historical markers and current SUBMITTED/UNDER_REVIEW status; assignment removal never unlocks. Approval reversal and reopening remain unsupported.
- **Priority history:** create immutable per-change records (request ID, old/new LOW/MEDIUM/HIGH, Admin actor, timestamp) in same transaction as priority update; default MEDIUM only for new requests, preserve legacy NULL/URGENT evidence.
- **Five in-app notifications only:** (1) Admin approval→requester; (2) Admin rejection→requester; (3) Technician assignment→requester and assigned technician; (4) IN_PROGRESS→requester; (5) RESOLVED→requester. Persist idempotent event and recipient rows transactionally with status changes; read/unread access is recipient-scoped. No submission, edit, cancellation, lifecycle email/SMS/push. Password-recovery SMS is a separate requirement.
- **Attachments:** private object storage; immutable metadata row with requester/authorization linkage; verify actual MIME and content, 5 images maximum per request, each ≤5 MB, JPEG/PNG/WEBP; serialize count checks and upload reservation, stage/commit/cleanup to handle object/SQL partial failures; first approval/assignment locks requester changes.
- **Request numbering:** database-backed monotonic unique request number, allocated transactionally; never use `MAX()+1`; existing rows receive separate stable identifiers with preserved creation order and an audited backfill only after approval. Gaps are acceptable.
- Eight lifecycle statuses remain SUBMITTED, UNDER_REVIEW, APPROVED, ASSIGNED, IN_PROGRESS, RESOLVED, REJECTED, CANCELLED; RESOLVED is terminal success; no CLOSED, reopening or reversal. Rejection only UNDER_REVIEW. No reassignment in frozen scope.

## Release decision

- Gate 0A: **BLOCKED** — original applied SQL and verified restore missing.
- Gate 0B: **CONDITIONAL** — mock tests only; real isolated concurrency/recovery and identity evidence missing.
- Gate 0C: **CONDITIONAL** — mapping proposed, not approved or applied.
- Gate 0D: **CONDITIONAL** — inspection role known, actual deployed runtime role and isolated security tests missing.

**Safe for PO review: YES. Merge-ready: NO. Phase 0 preparation documented; gates not closed.** Next action: obtain original migration SQL and independently verify an isolated backup restore, then conduct real disposable PostgreSQL/Auth bootstrap and concurrency tests. Do not touch production.
