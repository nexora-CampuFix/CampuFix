# Isolated PostgreSQL Backup & Restore Verification Script (SCRUM-61)
# Runs strictly against a local/isolated PostgreSQL instance — NEVER against live Supabase.
param(
  [Parameter(Mandatory = $true)]
  [string]$SourceDirectUrl,
  [string]$LocalAdminUrl = "postgresql://postgres:postgres@localhost:5432/postgres",
  [string]$IsolatedDbName = "campufix_restore_verify",
  [string]$DumpFile = ".\campufix_backup_$(Get-Date -Format 'yyyyMMddTHHmmssZ').dump"
)

$ErrorActionPreference = "Stop"

if ($LocalAdminUrl -match "supabase\.co|pooler\.supabase\.com") {
  throw "ABORT: LocalAdminUrl must point to an isolated local PostgreSQL instance, not Supabase."
}

Write-Host "[1/5] Creating custom-format pg_dump from source..."
pg_dump $SourceDirectUrl --format=custom --no-owner --no-privileges --file=$DumpFile
if ($LASTEXITCODE -ne 0) { throw "pg_dump failed with exit code $LASTEXITCODE" }

Write-Host "[2/5] Recreating isolated local database '$IsolatedDbName'..."
psql $LocalAdminUrl -v ON_ERROR_STOP=1 -c "DROP DATABASE IF EXISTS `"$IsolatedDbName`";"
psql $LocalAdminUrl -v ON_ERROR_STOP=1 -c "CREATE DATABASE `"$IsolatedDbName`";"

$IsolatedDbUrl = ($LocalAdminUrl -replace "/[^/]+$", "/$IsolatedDbName")

Write-Host "[3/5] Restoring dump into isolated local database..."
pg_restore --dbname=$IsolatedDbUrl --no-owner --no-privileges --single-transaction --exit-on-error $DumpFile
if ($LASTEXITCODE -ne 0) { throw "pg_restore failed with exit code $LASTEXITCODE" }

Write-Host "[4/5] Verifying _prisma_migrations provenance & core table counts (read-only)..."
psql $IsolatedDbUrl -v ON_ERROR_STOP=1 -c "SELECT migration_name, checksum, finished_at, rolled_back_at FROM _prisma_migrations ORDER BY started_at ASC;"
psql $IsolatedDbUrl -v ON_ERROR_STOP=1 -c "SELECT 'user_profiles' AS tbl, COUNT(*) FROM user_profiles UNION ALL SELECT 'campuses', COUNT(*) FROM campuses UNION ALL SELECT 'maintenance_categories', COUNT(*) FROM maintenance_categories UNION ALL SELECT 'maintenance_requests', COUNT(*) FROM maintenance_requests UNION ALL SELECT 'request_attachments', COUNT(*) FROM request_attachments UNION ALL SELECT 'invitations', COUNT(*) FROM invitations;"

Write-Host "[5/5] Isolated restore verification completed successfully. Dump file: $DumpFile"
