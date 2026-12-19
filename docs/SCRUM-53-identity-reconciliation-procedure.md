# SCRUM-53: Identity Reconciliation Procedure

## 1. Purpose
Define a strict, evidence-based, and operator-audited procedure for identifying and resolving ambiguous or legacy identity records between **Supabase Auth** (`auth.users`) and **CampuFix PostgreSQL** (`user_profiles`), without ever silently relinking identities or inferring roles.

## 2. Current Identity Linkage in Codebase
In `backend/prisma/schema.prisma` (`UserProfile`) and `backend/src/modules/auth/auth.service.ts` (`getOrCreateProfileForAuthUser`):
- `user_profiles.auth_user_id` is `@unique` and stores the Supabase Auth UUID (`auth.users.id`).
- `user_profiles.email` is `@unique` and normalized to lowercase (`trim().toLowerCase()`).
- `user_profiles.role` (`STUDENT | STAFF | ADMIN | TECHNICIAN`) is stored exclusively in PostgreSQL. `auth.service.ts` **never** trusts `user_metadata` for roles.
- **Built-in Runtime Guard:** When `authenticate` (`auth.middleware.ts`) resolves `getOrCreateProfileForAuthUser(authUser)`:
  1. Looks up `user_profiles` by `authUserId`. If found but `profile.email !== authUser.email`, throws `409 DUPLICATE_PROFILE`.
  2. Otherwise looks up `user_profiles` by `email`. If found (meaning `authUserId` does not match), throws `409 DUPLICATE_PROFILE` (`"An account profile with this email already exists and cannot be relinked"`).

## 3. Non-Negotiable Reconciliation Rules
1. **NEVER silently relink** `user_profiles.auth_user_id` by matching email automatically.
2. **NEVER infer or guess roles** (`ADMIN`, `TECHNICIAN`, `STAFF`, `STUDENT`) from email domain, display name, or Supabase `user_metadata`.
3. **NEVER mutate production accounts** without a logged ticket, read-only evidence snapshot, and explicit operator approval.
4. **NEVER delete historical `user_profiles` rows** that have foreign-key references (`maintenance_requests`, `request_status_histories`, `assignment_histories`, `audit_logs`); use `account_status = 'SUSPENDED'` instead.

## 4. Edge Cases & Read-Only SQL Detection Queries

### Edge Case 1: Email Exists in `user_profiles` with Mismatched `auth_user_id`
Occurs when a user was pre-provisioned or recreated in Supabase Auth with a new UUID.
```sql
-- Cross-schema read-only check (requires Supabase postgres/service read access)
SELECT
  p.id AS profile_id,
  p.email AS profile_email,
  p.auth_user_id AS profile_auth_id,
  u.id AS supabase_auth_id,
  u.email_confirmed_at,
  p.role,
  p.account_status
FROM public.user_profiles p
JOIN auth.users u ON LOWER(TRIM(p.email)) = LOWER(TRIM(u.email))
WHERE p.auth_user_id <> u.id::text;
```

### Edge Case 2: Case-Sensitivity / Whitespace Duplicate Emails in `user_profiles`
```sql
SELECT
  LOWER(TRIM(email)) AS normalized_email,
  COUNT(*) AS row_count,
  ARRAY_AGG(id) AS profile_ids,
  ARRAY_AGG(role) AS roles
FROM public.user_profiles
GROUP BY LOWER(TRIM(email))
HAVING COUNT(*) > 1;
```

### Edge Case 3: Orphaned `user_profiles` (No Matching `auth.users` Row)
```sql
SELECT
  p.id,
  p.auth_user_id,
  p.email,
  p.role,
  p.account_status,
  p.created_at
FROM public.user_profiles p
LEFT JOIN auth.users u ON p.auth_user_id = u.id::text
WHERE u.id IS NULL;
```

### Edge Case 4: Unverified Legacy Accounts in `auth.users`
```sql
SELECT
  u.id AS supabase_auth_id,
  u.email,
  u.email_confirmed_at,
  u.created_at,
  p.id AS profile_id,
  p.role
FROM auth.users u
LEFT JOIN public.user_profiles p ON p.auth_user_id = u.id::text
WHERE u.email_confirmed_at IS NULL;
```

## 5. Manual Operator Approval Workflow & Audit Log Format
1. **Detect:** Run the read-only queries above and attach the exact output to the incident/Jira ticket.
2. **Verify Ownership:** Confirm with the account owner or institutional directory which `auth.users.id` is authoritative.
3. **Approve:** Obtain written sign-off from a designated Administrator + Backend Owner.
4. **Execute in Single Transaction:** Update only the approved `user_profiles.id` row inside `BEGIN; ... COMMIT;` and insert a corresponding `audit_logs` record.
5. **Required Audit Log Format (`audit_logs`):**
   ```json
   {
     "actorUserId": "<approving-admin-profile-uuid>",
     "action": "IDENTITY_RECONCILED_MANUAL",
     "targetType": "UserProfile",
     "targetId": "<target-profile-uuid>",
     "metadata": {
       "ticketRef": "SCRUM-XXX",
       "previousAuthUserId": "<old-auth-uuid>",
       "newAuthUserId": "<verified-auth-uuid>",
       "reason": "Verified institutional identity ownership after Auth recreation",
       "approvedBy": "<operator-email>"
     }
   }
   ```
