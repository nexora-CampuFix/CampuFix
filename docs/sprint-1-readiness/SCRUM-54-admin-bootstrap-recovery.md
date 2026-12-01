# SCRUM-54: Admin Bootstrap & Operational Recovery Runbook

## 1. Purpose
Document the operational bootstrap and recovery runbook for the initial `ADMIN` account across Supabase Auth and Prisma `UserProfile`, grounded in `backend/src/modules/admin/admin-seed.service.ts` and `backend/src/scripts/seed-admin.ts`, and verify idempotency, concurrency, and partial-failure recovery using isolated fixtures.

## 2. Existing Implementation Summary
- **Entrypoint:** `npm run seed:admin -- --confirm <ADMIN_SEED_SECRET>` (`backend/src/scripts/seed-admin.ts`).
- **Guards in `seedInitialAdmin()`:**
  1. `ADMIN_SEED_SECRET` must be >= 16 characters and match `--confirm` using constant-time `crypto.timingSafeEqual`.
  2. `ADMIN_SEED_EMAIL` must be a valid email; `ADMIN_SEED_PASSWORD` must be >= 12 characters.
  3. **Idempotency:** Checks `prisma.userProfile.findFirst({ where: { role: UserRole.ADMIN } })`. If any `ADMIN` exists, returns `"ALREADY_EXISTS"` without mutating anything.
  4. **Non-promotion guard:** Checks `prisma.userProfile.findUnique({ where: { email } })`. If a non-admin profile already owns that email, throws `AdminSeedError` rather than silently promoting the user.
  5. **Compensating rollback:** Calls `supabaseAdmin.auth.admin.createUser(...)` with `email_confirm: true`, then creates `UserProfile` (`role: ADMIN`, `accountStatus: ACTIVE`) and records `ADMIN_SEEDED` in `audit_logs`. If the Prisma write or audit log fails, `catch` deletes the newly created Supabase Auth user (`admin.auth.admin.deleteUser(data.user.id)`).

## 3. Operational Recovery Runbook

### Scenario A: First-Time Admin Bootstrap
1. Set `ADMIN_SEED_SECRET` (>= 16 chars), `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD` (>= 12 chars), `DATABASE_URL`, `SUPABASE_URL`, and `SUPABASE_SERVICE_ROLE_KEY` in the trusted backend environment.
2. Run:
   ```bash
   npm --prefix backend run seed:admin -- --confirm "<ADMIN_SEED_SECRET>"
   ```
3. Expected output: `Initial administrator created.` (re-running prints `An administrator already exists. Nothing was changed.`).

### Scenario B: Locked-Out or Compromised Admin Account (Without Touching Unrelated Accounts)
1. **Verify current admin state (read-only):**
   ```sql
   SELECT id, auth_user_id, email, role, account_status, created_at
   FROM user_profiles
   WHERE role = 'ADMIN';
   ```
2. **Password Reset (Account Intact):** Use Supabase Dashboard -> Authentication -> Users -> Send Password Recovery for the specific `auth_user_id`, or have the admin use `/api/v1/auth/forgot-password`.
3. **Suspended Admin Recovery:** Never delete historical records. If an admin was suspended in error and another `ADMIN` exists, reactivate via the Admin API (`PATCH /api/v1/admin/users/:id/status`). If the sole `ADMIN` is suspended, follow an audited change-management ticket to update `account_status = 'ACTIVE'` for that exact `id` only, and record an `AuditLog` entry.
4. **Partial Failure State (Orphaned Auth User or Missing Profile):**
   - If `seedInitialAdmin` failed after `createUser`, `deleteUser` automatically runs in the `catch` block.
   - If a network interruption prevented `deleteUser` from completing, verify in Supabase Auth whether `ADMIN_SEED_EMAIL` exists without a matching `user_profiles` row, remove only that orphaned Auth user after operator sign-off, and re-run `npm run seed:admin`.

## 4. Isolated Verification Suite & Real Test Output
Created [`backend/tests/admin-bootstrap.isolated.test.ts`](../../backend/tests/admin-bootstrap.isolated.test.ts) using fully isolated in-memory mocks (`vi.mock`) for Prisma, Supabase Admin Auth, and `recordAuditLog` (zero live DB or Auth calls).

**Command executed:**
```bash
npm --prefix backend exec vitest run tests/admin-bootstrap.isolated.test.ts tests/request-contract.isolated.test.ts
```

**Observed output:**
```text
 RUN  v5.1.0 C:/Users/h/Desktop/ALLin1/CampuFix

 ✓ backend/tests/admin-bootstrap.isolated.test.ts (4 tests) 5ms
stderr | backend/tests/request-contract.isolated.test.ts
◇ injected env (0) from .env

 ✓ backend/tests/request-contract.isolated.test.ts (6 tests) 9ms

 Test Files  2 passed (2)
      Tests  10 passed (10)
   Start at  18:37:22
   Duration  459ms (import 57%, transform 36%, tests 3%, worker 3%)
```

Verified cases in `admin-bootstrap.isolated.test.ts`:
1. **Idempotency:** First call returns `"CREATED"`; second and third calls return `"ALREADY_EXISTS"` with 1 Auth user, 1 `ADMIN` profile, and 1 `ADMIN_SEEDED` audit log.
2. **Concurrency:** Simultaneous `Promise.allSettled` calls result in exactly 1 `UserProfile` and 1 Auth user—no duplicates or orphans.
3. **Partial failure recovery:** Simulated `prisma.userProfile.create` failure triggers `deleteUser` rollback (0 Auth users, 0 profiles), and a subsequent retry succeeds (`"CREATED"`).
4. **Security guards:** Rejects mismatched secret (`AdminSeedError`) and refuses to promote an existing `STUDENT` account.
