#!/usr/bin/env bash
# Isolated PostgreSQL Backup & Restore Verification Script (SCRUM-61)
# Runs strictly against a local/isolated PostgreSQL instance — NEVER against live Supabase.
set -euo pipefail

SOURCE_DIRECT_URL="${SOURCE_DIRECT_URL:-}"
LOCAL_ADMIN_URL="${LOCAL_ADMIN_URL:-postgresql://postgres:postgres@localhost:5432/postgres}"
ISOLATED_DB_NAME="${ISOLATED_DB_NAME:-campufix_restore_verify}"
DUMP_FILE="${DUMP_FILE:-./campufix_backup_$(date -u +%Y%m%dT%H%M%SZ).dump}"

if [[ -z "$SOURCE_DIRECT_URL" ]]; then
  echo "ERROR: Set SOURCE_DIRECT_URL (read-only/backup connection string) before running." >&2
  exit 1
fi

if [[ "$LOCAL_ADMIN_URL" == *"supabase.co"* || "$LOCAL_ADMIN_URL" == *"pooler.supabase.com"* ]]; then
  echo "ABORT: LOCAL_ADMIN_URL must point to an isolated local PostgreSQL instance, not Supabase." >&2
  exit 1
fi

echo "[1/5] Creating custom-format pg_dump from source..."
pg_dump "$SOURCE_DIRECT_URL" \
  --format=custom \
  --no-owner \
  --no-privileges \
  --file="$DUMP_FILE"

echo "[2/5] Recreating isolated local database '$ISOLATED_DB_NAME'..."
psql "$LOCAL_ADMIN_URL" -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS \"$ISOLATED_DB_NAME\";"
psql "$LOCAL_ADMIN_URL" -v ON_ERROR_STOP=1 -c "CREATE DATABASE \"$ISOLATED_DB_NAME\";"

ISOLATED_DB_URL="${LOCAL_ADMIN_URL%/*}/${ISOLATED_DB_NAME}"

echo "[3/5] Restoring dump into isolated local database..."
pg_restore \
  --dbname="$ISOLATED_DB_URL" \
  --no-owner \
  --no-privileges \
  --single-transaction \
  --exit-on-error \
  "$DUMP_FILE"

echo "[4/5] Verifying _prisma_migrations provenance & core table counts (read-only)..."
psql "$ISOLATED_DB_URL" -v ON_ERROR_STOP=1 -c "
SELECT migration_name, checksum, finished_at, rolled_back_at
FROM _prisma_migrations
ORDER BY started_at ASC;
"

psql "$ISOLATED_DB_URL" -v ON_ERROR_STOP=1 -c "
SELECT 'user_profiles' AS tbl, COUNT(*) FROM user_profiles
UNION ALL SELECT 'campuses', COUNT(*) FROM campuses
UNION ALL SELECT 'maintenance_categories', COUNT(*) FROM maintenance_categories
UNION ALL SELECT 'maintenance_requests', COUNT(*) FROM maintenance_requests
UNION ALL SELECT 'request_attachments', COUNT(*) FROM request_attachments
UNION ALL SELECT 'invitations', COUNT(*) FROM invitations;
"

echo "[5/5] Isolated restore verification completed successfully. Dump file: $DUMP_FILE"
