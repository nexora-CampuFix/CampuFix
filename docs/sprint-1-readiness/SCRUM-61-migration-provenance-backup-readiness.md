# SCRUM-61: Migration Provenance & Isolated Backup/Restore Readiness

## 1. Purpose
Verify the provenance of all Prisma SQL migrations on disk and document the exact procedure and executable scripts to validate PostgreSQL backup restoration in an isolated local environment without touching live Supabase data.

## 2. Migration Inventory & Exact SHA-256 Checksums
All migration files in `backend/prisma/migrations/` were hashed directly from disk using `Get-FileHash -Algorithm SHA256`:

| Migration Directory | File | SHA-256 Checksum (lowercase hex) | Scope |
| :--- | :--- | :--- | :--- |
| `20261102000000_init` | `migration.sql` | `3dccb437b8787acf8ae66087fde80c75b8507b925d6b91f5cd8cf08cbe77ccb0` | Core enums, `user_profiles`, location hierarchy, `maintenance_categories`, `maintenance_requests`, histories, `audit_logs` |
| `20261103000000_invitations` | `migration.sql` | `673d25f12a09cabb6fd0afb20332c187c257386d2b20bce4526e2c78c0e6db53` | `InvitationStatus` enum, `invitations` table, `token_hash` unique index, `email` index, `invited_by_id` FK |
| `20261201000000_four_roles` | `migration.sql` | `e8d3ed430a5a2a44160d2f4afebe84c884cc842aea2af6f857f9eb9af4d15a55` | 4-role `UserRole` alignment (`STUDENT`, `STAFF`, `ADMIN`, `TECHNICIAN`) |
| `20261201010000_request_submission_attachments` | `migration.sql` | `c5e47dcbd9e3f551ec1fca56bd682e76c50bcef1816fcf1caa9af1aa6c25c408` | `maintenance_request_number_seq`, `request_number`, `idempotency_key`, `request_attachments` table |
| `20261201020000_dedupe_categories` | `migration.sql` | `f2f8ec17ef260582646c650f88670587727e3fc468e03d31b5053da728abf48b` | Reassigns legacy category names to 8 approved categories and deletes legacy duplicates |

## 3. Read-Only Provenance Verification Against `_prisma_migrations`
Run the following read-only `SELECT` query against the target database (via `DIRECT_URL` in a read-only session) and compare `checksum` against the table above:

```sql
SELECT
  migration_name,
  checksum,
  finished_at,
  rolled_back_at,
  applied_steps_count
FROM _prisma_migrations
ORDER BY started_at ASC;
```

**Expected invariant:** Every row has `finished_at IS NOT NULL`, `rolled_back_at IS NULL`, and `checksum` matching the disk SHA-256 above. Any mismatch indicates an edited or out-of-band migration and must be investigated before running `prisma migrate deploy`.

## 4. Supabase PostgreSQL Backup & Isolated Restore Procedure
1. **Managed Supabase Backups:** Supabase provides automated daily physical backups (and Point-in-Time Recovery on Pro+ plans) accessible via the Supabase Dashboard (`Database -> Backups`).
2. **Logical Backup & Isolated Local Restore Validation:**
   - Local PostgreSQL CLI tools (`pg_dump`, `pg_restore`, `psql`) were checked in the current Windows workspace and are not pre-installed on `PATH`.
   - Executable verification scripts are provided for both POSIX and Windows environments:
     - [`backend/scripts/verify-isolated-restore.sh`](../../backend/scripts/verify-isolated-restore.sh)
     - [`backend/scripts/verify-isolated-restore.ps1`](../../backend/scripts/verify-isolated-restore.ps1)

### Exact Commands (Isolated Local Postgres Only)
```bash
# 1. Dump from source using DIRECT_URL (port 5432, never transaction pooler 6543)
pg_dump "$SOURCE_DIRECT_URL" --format=custom --no-owner --no-privileges --file=campufix_backup.dump

# 2. Create fresh isolated local database (never target Supabase)
psql "postgresql://postgres:postgres@localhost:5432/postgres" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS campufix_restore_verify;"
psql "postgresql://postgres:postgres@localhost:5432/postgres" -v ON_ERROR_STOP=1 -c "CREATE DATABASE campufix_restore_verify;"

# 3. Restore atomically
pg_restore --dbname="postgresql://postgres:postgres@localhost:5432/campufix_restore_verify" --no-owner --no-privileges --single-transaction --exit-on-error campufix_backup.dump

# 4. Verify _prisma_migrations and core table row counts (read-only)
psql "postgresql://postgres:postgres@localhost:5432/campufix_restore_verify" -c "SELECT migration_name, checksum, finished_at FROM _prisma_migrations ORDER BY started_at ASC;"
```

Both `verify-isolated-restore.sh` and `verify-isolated-restore.ps1` include an explicit guard that aborts if `LOCAL_ADMIN_URL` contains `supabase.co` or `pooler.supabase.com`.
