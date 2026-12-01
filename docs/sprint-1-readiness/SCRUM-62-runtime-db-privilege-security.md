# SCRUM-62: Runtime Database Privilege & Security Verification

## 1. Purpose
Audit how CampuFix initializes PostgreSQL and Supabase clients, document privilege separation between migrations and runtime queries, and provide a read-only SQL audit script to inspect active roles, RLS policies, table/sequence grants, and `SECURITY DEFINER` functions.

## 2. Current Connection & Client Initialization (Codebase Evidence)
- **Prisma (`backend/prisma/schema.prisma` & `backend/src/config/prisma.ts`):**
  - `url = env("DATABASE_URL")` — Supabase transaction pooler (port `6543`, `?pgbouncer=true`) used by the runtime Express API via singleton `prisma`.
  - `directUrl = env("DIRECT_URL")` — Direct session connection (port `5432`) used by Prisma CLI (`prisma migrate deploy`, `prisma db seed`).
  - `checkDatabaseConnection()` executes `SELECT 1` and redacts credentials (`://user:*****@`) from any error message.
- **Supabase JS (`backend/src/config/supabase.ts`):**
  - `getSupabaseClient()` uses `SUPABASE_ANON_KEY` (or `SUPABASE_PUBLISHABLE_KEY`) with `persistSession: false`, `autoRefreshToken: false` — used for public `signUp`, `signInWithPassword`, `resetPasswordForEmail`, and `auth.getUser(token)`.
  - `getSupabaseAdminClient()` uses `SUPABASE_SERVICE_ROLE_KEY` — used strictly in privileged backend paths:
    1. `admin-seed.service.ts` (`auth.admin.createUser` / `deleteUser` during CLI bootstrap).
    2. `auth.service.ts` (`auth.admin.signOut`, rate-limit fallback `createUser`, and `updateUserById` when `EMAIL_VERIFICATION_REQUIRED=false`).

## 3. Privilege Separation Model
| Path | Credential | Intended Role / Scope |
| :--- | :--- | :--- |
| Runtime Express API -> Postgres | `DATABASE_URL` (port 6543) | Application DML only (`SELECT`, `INSERT`, `UPDATE`, `DELETE` on app tables + `USAGE, SELECT` on `maintenance_request_number_seq`). Should **not** own schema or bypass audit controls if a dedicated app role is provisioned. |
| Schema Migrations & Seeds | `DIRECT_URL` (port 5432) | Privileged DDL / migration role (`_prisma_migrations` ownership). Never used by Express request handlers. |
| Public Auth / Token Verification | `SUPABASE_ANON_KEY` | Unprivileged Supabase Auth API calls. |
| Backend Admin Auth Operations | `SUPABASE_SERVICE_ROLE_KEY` | Server-side only; never exposed to frontend or logged (`errorHandler.ts` redacts `service_role` keys and JWTs). |

## 4. Read-Only SQL Audit Script
Execute [`backend/scripts/audit-db-security.sql`](../../backend/scripts/audit-db-security.sql) in a read-only session (`psql "$DIRECT_URL" -f backend/scripts/audit-db-security.sql`) to inspect:
1. `current_user`, `session_user`, `current_database()`, `version()`
2. Non-system role attributes (`rolsuper`, `rolbypassrls`, `rolcreaterole`, `rolcreatedb`) from `pg_roles`
3. RLS enablement (`relrowsecurity`, `relforcerowsecurity`) across all `public` tables
4. Active policies in `pg_policies`
5. Schema `USAGE`/`CREATE` privileges for `anon`, `authenticated`, `service_role`, `postgres`, `authenticator`
6. Table-level `GRANT`s in `information_schema.role_table_grants`
7. Sequence `USAGE` privileges (`maintenance_request_number_seq`)
8. `SECURITY DEFINER` functions in `pg_proc` (`prosecdef = true`, `proconfig` `search_path`)

## 5. Pre-Production Findings & Review Checklist (Based on Schema & Supabase Setup)
1. **Default `postgres` Connection in `.env.example`:** Both `DATABASE_URL` and `DIRECT_URL` templates use `postgres.[project-ref]`, which has elevated privileges (`rolbypassrls` / table owner). Before production, verify whether runtime `DATABASE_URL` can be scoped to a least-privilege application role or ensure PostgREST/Data API access is locked down.
2. **Supabase `anon` / `authenticated` Exposure on `public` Schema:** Prisma migrations (`20261102000000_init` through `20261201020000_dedupe_categories`) create all 12 tables (`user_profiles`, `campuses`, `blocks`, `floors`, `rooms`, `maintenance_categories`, `maintenance_requests`, `request_attachments`, `request_status_histories`, `assignment_histories`, `audit_logs`, `invitations`) in the `public` schema **without** `ENABLE ROW LEVEL SECURITY` statements.
   - **Risk:** On Supabase, tables in `public` are exposed via PostgREST to `anon` and `authenticated` roles if default schema/table grants exist and RLS is disabled.
   - **Required Review:** Run `audit-db-security.sql` against the target Supabase project to confirm whether `anon`/`authenticated` have `SELECT`/`INSERT`/`UPDATE`/`DELETE` grants or if RLS must be enabled (deny-all for `anon`/`authenticated` since all app access goes through the Express API).
3. **`audit_logs` & `invitations` Sensitivity:** `invitations.token_hash`, `user_profiles.email`, and `audit_logs.metadata` must never be readable via Supabase `anon` key.
4. **`maintenance_request_number_seq`:** Ensure the runtime DB role has `USAGE` / `SELECT` on `maintenance_request_number_seq` so `nextval('maintenance_request_number_seq')` succeeds during request creation.
