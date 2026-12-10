-- Read-Only Runtime Database Privilege & Security Audit (SCRUM-62)
-- Safe to run against any PostgreSQL / Supabase instance: performs SELECT queries only.
-- No DDL, no DML, no role/grant/RLS mutations.

-- 1. Active session & role identity
SELECT
  current_user      AS current_user,
  session_user      AS session_user,
  current_database() AS database_name,
  version()         AS postgres_version;

-- 2. Role attributes for non-system roles
SELECT
  rolname,
  rolsuper,
  rolinherit,
  rolcreaterole,
  rolcreatedb,
  rolcanlogin,
  rolbypassrls
FROM pg_roles
WHERE rolname NOT LIKE 'pg_%'
ORDER BY rolname;

-- 3. Row-Level Security (RLS) status on all public schema tables
SELECT
  n.nspname AS schema_name,
  c.relname AS table_name,
  c.relrowsecurity AS rls_enabled,
  c.relforcerowsecurity AS rls_forced
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'public'
  AND c.relkind = 'r'
ORDER BY c.relname;

-- 4. Active RLS policies in public schema
SELECT
  schemaname,
  tablename,
  policyname,
  permissive,
  roles,
  cmd,
  qual,
  with_check
FROM pg_policies
WHERE schemaname = 'public'
ORDER BY tablename, policyname;

-- 5. Schema-level privileges on public schema
SELECT
  nspname AS schema_name,
  r.rolname AS grantee,
  pg_catalog.has_schema_privilege(r.oid, n.oid, 'USAGE')  AS has_usage,
  pg_catalog.has_schema_privilege(r.oid, n.oid, 'CREATE') AS has_create
FROM pg_namespace n
CROSS JOIN pg_roles r
WHERE n.nspname = 'public'
  AND r.rolname IN ('anon', 'authenticated', 'service_role', 'postgres', 'authenticator')
ORDER BY r.rolname;

-- 6. Table-level GRANTs in public schema
SELECT
  grantee,
  table_schema,
  table_name,
  privilege_type,
  is_grantable
FROM information_schema.role_table_grants
WHERE table_schema = 'public'
  AND grantee IN ('PUBLIC', 'anon', 'authenticated', 'service_role', 'postgres', 'authenticator')
ORDER BY table_name, grantee, privilege_type;

-- 7. Sequence GRANTs (e.g. maintenance_request_number_seq)
SELECT
  object_schema,
  object_name,
  grantee,
  privilege_type
FROM information_schema.usage_privileges
WHERE object_schema = 'public'
  AND object_type = 'SEQUENCE'
ORDER BY object_name, grantee;

-- 8. SECURITY DEFINER functions in public schema (review for search_path pinning & least privilege)
SELECT
  n.nspname AS schema_name,
  p.proname AS function_name,
  pg_get_userbyid(p.proowner) AS owner,
  p.prosecdef AS security_definer,
  p.proconfig AS function_config
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.prosecdef = true
ORDER BY p.proname;

-- 9. Supabase Storage buckets visibility audit (Source Item 37: verify no public buckets exist)
-- Expected result: 0 rows with public = true (all buckets private or no buckets configured).
SELECT
  id,
  name,
  public,
  file_size_limit,
  allowed_mime_types,
  created_at
FROM storage.buckets
ORDER BY name;
