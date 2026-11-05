# Phase 0 remediation — evidence and operator runbook

Baseline: `d63fdcd1fa548b84ac6d7ea889c96cf1b575b134`. Changes in this branch are **repository-only**. They have not been deployed or tested against production.

## Migration provenance — BLOCKED

- The complete frozen Git tree contains only `20261102000000_init/migration.sql` and `20261103000000_invitations/migration.sql`.
- Invitations migration first appears on the backend branch at commit `f380a04986cfdab46210ef150d05f0e686773e63`; the file is unchanged at the frozen baseline.
- SHA-256 of repository invitations SQL (LF): `ae87878cc809e170b388c0a73dfb90cca7a23601e57f7b1fe16c4dc5f0696a33`.
- SHA-256 after LF→CRLF: `880c31f456de608216fa60f81f325b1c1e63b84d98fb7f0cf5e0696a33`.
- Live `_prisma_migrations.checksum`: `673d25f12a09cabb6fd0afb20332c187c257386d2b20bce4526e2c78c0e6db53`.
- The mismatch cannot be explained by ordinary line-ending conversion alone. Neither original applied SQL nor a trustworthy deployment artifact was recovered.
- **Do not edit applied migration SQL, rewrite the checksum, run migrate resolve, or apply new migrations** until the applied file provenance and a tested recovery path are established.

Operator: locate original deploy workspace, migration artifact, CI logs, or secure backup; compute SHA-256 of original raw bytes and compare. Independently compare the resulting invitations table, indexes, foreign key, and enum with live catalog. Escalate unresolved provenance to the database maintainer.

## Recovery — NOT VERIFIED

Project tier, actual scheduled backups, retention, PITR coverage and isolated restore are unverified. Authorized Supabase organization operator must inspect Database → Backups and project billing/compute settings. Supabase documentation: https://supabase.com/docs/guides/platform/backups

1. Record project version, PostgreSQL version, extension list, role/grant requirements, Prisma schema and migration files, and application release commit.
2. Obtain an operator-authorized, consistent logical export via documented Supabase CLI `db dump` or compatible `pg_dump` with a single MVCC snapshot; include schema, data, migration history and required Auth tables. Confirm the chosen export mode actually includes Auth; default CLI modes may omit managed schemas or data.
3. Export or securely document Auth provider configuration, redirect URLs, SMTP/SMS settings, application configuration and secret inventory separately. Never print secret values in an audit.
4. Provision a separately authorized isolated project/database. Use independent credentials and disabled external Auth callbacks, email, SMS, cron jobs and production traffic.
5. Restore schema/data with correct ownership/extension compatibility, then validate counts, foreign keys, Auth-profile bindings, migration records, enum values, and representative request histories.
6. Verify app boot and isolated test flows without production integrations. Record timestamps, exact commands (redacted), operator, backup age, restore time, and discrepancies.
7. Storage backup is separate: database dumps include metadata, not object bytes. Record bucket settings/policies and independently export object contents when Storage is introduced.
8. Store recovery artifacts encrypted with restricted access; test recovery and secret rotation. Do not restore into production during Phase 0.

Required operator permissions: Supabase project/organization backup/billing visibility; database export access; isolated project provisioning; authorized access to deployment secret inventory. No isolated restore was performed by this repository remediation.

## Identity — unresolved manual decisions

Never infer STUDENT versus STAFF from email, display name or the old `STUDENT_STAFF` value. Two unmatched profiles must remain unchanged; three legacy profiles require trusted classification evidence. Maintain original profile IDs and foreign-key histories. An authorized identity administrator must verify provisioning records, original ownership and independent identity evidence before any binding or classification. Public login must not rebind an existing profile merely because its email matches.

## Admin bootstrap — repository implementation staged, deployment blocked

An additive, **unapplied** migration `20261105000000_admin_bootstrap_state` introduces a singleton state record. The CLI now uses a PostgreSQL transaction and advisory lock to serialize first-use claims, persists `CLAIMED` before Supabase Auth creation, and records `COMPLETED` with profile and audit log in one SQL transaction. A completed or incomplete claim is never automatically reopened. Existing non-admin profiles with no marker cause bootstrap to fail closed, so this **cannot bootstrap the currently observed production data** without an authorized privileged recovery decision.

**Partial-failure procedure:** A failure after `CLAIMED` must leave the marker in place. The operator must inspect the Auth user, SQL profile and audit log with trusted credentials, document the incident and reconcile manually; never rerun bootstrap or delete an Auth user automatically. The privileged no-active-Admin recovery process must be separately approved and audited. No public endpoint exists. Do not run the CLI against production. The migration must not be deployed until migration provenance, isolated restore and SQL role privileges are verified.

## Legacy data and reference data

Preserve the existing request's null priority and null building as historical values; `AMFI-04 classroom` is free text, not a verified building ID. The new-submission API can require an active building and assign MEDIUM while historical records remain nullable. Do not add global NOT NULL constraints until the historical exception is resolved.

Frozen categories: Electrical & Lighting; Plumbing & Water; Heating & Cooling; Classroom IT & AV; Furniture & Fixtures; Building & Facilities; Cleaning & Sanitation; Other. Existing category IDs and references must be preserved. Do not automatically rename, merge, delete, or seed category records. Retain General Maintenance as a legacy category pending PO-approved mapping.

## Concurrency and lifecycle — partial repository hardening

Request status transitions have been converted from unconditional `update({where:{id}})` to conditional `updateMany` with stale-state conflict detection. This prevents two simultaneous transitions from both succeeding against the same expected status, while retaining transactional history writes. **It does not yet establish complete Beta readiness**: priority history, transactional audit/notification outbox, durable requester lock, submission idempotency, attachment metadata/count serialization, and removal of historical PostgreSQL CLOSED/URGENT enum dependencies, and comprehensive isolated integration testing require further work. The obsolete close and reassign API routes and frontend controls were removed, while historical `closed_at` data and enum values were preserved.

## Runtime security — evidence outstanding

Frontend source at the frozen commit was searched across 24 files: Supabase is used for Auth/session, not direct table/RPC/Storage operations. Runtime Express login role, memberships, BYPASSRLS, service-role usage, and deployed configuration remain unverified. Do not infer runtime role from SQL inspector. Do not modify production grants, RLS, `rls_auto_enable()` or `ensure_rls` without an authorized deployment/restore plan.

## Gate verdict

- 0A Recoverability/migration integrity: BLOCKED.
- 0B Identity/bootstrap integrity: CONDITIONAL (repository gate staged; identity evidence and recovery procedure unresolved).
- 0C Legacy data/reference alignment: CONDITIONAL.
- 0D Runtime security/contracts: CONDITIONAL.

**PHASE 0 BLOCKED.** Repository changes are not deployment authorization.

## Repository verification

A dedicated GitHub Actions workflow `.github/workflows/phase0-verify.yml` uses `npm ci` in each workspace, `prisma generate`, backend/frontend TypeScript checks, backend/frontend production builds, and explicitly selected database-independent Vitest suites. It does not load production secrets or run Supabase-dependent integration suites. The initial workflow run at commit `a458093965c008398b584d575f367c050fe92c09` succeeded; later branch commits require their own successful run before verification can be claimed. Legacy integration suites contain outdated CLOSED/URGENT/reassignment assertions and require isolated database fixtures and careful rewrite, not execution against production.
