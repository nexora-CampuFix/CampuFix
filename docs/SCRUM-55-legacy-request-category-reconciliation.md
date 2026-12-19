# SCRUM-55: Legacy Request & Category Reconciliation Plan

## 1. Purpose
Define non-destructive reconciliation rules for historical/legacy maintenance request data and categories without fabricating backfills or overwriting original evidence.

## 2. Current Schema Fields (`backend/prisma/schema.prisma`)
- **`MaintenanceRequest` (`maintenance_requests`):**
  - Identifiers: `id` (`uuid`), `requestNumber` (`request_number`, unique `CF-YYYY-NNNNNN`), `idempotencyKey` (`idempotency_key`, nullable)
  - Category: `categoryId` (`category_id` -> `maintenance_categories.id`, `onDelete: Restrict`)
  - Location: `campusId` (`campus_id`, required), `blockId` (`block_id`, nullable, `onDelete: SetNull`), `floorId` (`floor_id`, nullable), `roomId` (`room_id`, nullable), `additionalLocationDetails` (`additional_location_details`, nullable)
  - Status (`RequestStatus`): `SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `ASSIGNED`, `IN_PROGRESS`, `RESOLVED`, `CLOSED`, `REJECTED`, `CANCELLED`
  - Priority (`RequestPriority?`): `LOW`, `MEDIUM`, `HIGH`, `URGENT` (nullable in schema, `@default(MEDIUM)` for new inserts)
  - Timestamps: `createdAt`, `updatedAt`, `resolvedAt`, `closedAt`
- **`MaintenanceCategory` (`maintenance_categories`):**
  - `id` (`uuid`), `name` (`unique`), `description` (nullable), `isActive` (`boolean`)
  - Seeded 8 approved categories (`backend/prisma/seed.ts`):
    1. `Electrical & Lighting`
    2. `Plumbing & Water`
    3. `Heating & Cooling`
    4. `Classroom IT & AV`
    5. `Furniture & Fixtures`
    6. `Building & Facilities`
    7. `Cleaning & Sanitation`
    8. `Other`

## 3. Existing Category Deduplication Baseline
Migration `20261201020000_dedupe_categories` already established explicit deterministic mappings for 4 legacy category names:
- `Electrical` -> `Electrical & Lighting`
- `Plumbing` -> `Plumbing & Water`
- `HVAC` -> `Heating & Cooling`
- `General Maintenance` -> `Building & Facilities`

## 4. Mandatory Data Preservation Rules
1. **Preserve Legacy IDs in Dedicated Reference Fields:**
   - Any imported or migrated legacy request must retain its original legacy request ID and original legacy category ID/name in dedicated auditable reference fields (or an immutable reconciliation mapping/audit table) rather than overwriting `request_number` or discarding provenance.
2. **Explicit Category Mapping Only (No Guessing):**
   - Map only unambiguously known legacy categories (such as the 4 verified mappings above).
   - Flag any unknown, free-text, or ambiguous legacy category for **manual operator review**—never auto-guess or silently coerce to `"Other"`.
3. **Preserve Unknown `NULL` Values as `NULL`:**
   - If a historical record has `block_id IS NULL` (building/block unknown) or `priority IS NULL`, **preserve `NULL`** during reconciliation. Strictly **no fabricated default backfills** (do not invent a placeholder block or overwrite `NULL` priority with `MEDIUM`).
4. **Preserve Historical `CLOSED` & `URGENT` Evidence:**
   - Legacy records with `status = 'CLOSED'` (including `closed_at` / `resolved_at` timestamps and `request_status_histories`) and `priority = 'URGENT'` must remain intact and must not be normalized or downgraded.

## 5. Read-Only Pre-Reconciliation Inspection Queries
```sql
-- 1. Surface any requests with NULL block_id or NULL priority (must remain NULL)
SELECT id, request_number, status, priority, campus_id, block_id, created_at
FROM maintenance_requests
WHERE block_id IS NULL OR priority IS NULL;

-- 2. Surface any inactive or non-standard categories still referenced by requests
SELECT c.id, c.name, c.is_active, COUNT(r.id) AS request_count
FROM maintenance_categories c
LEFT JOIN maintenance_requests r ON r.category_id = c.id
GROUP BY c.id, c.name, c.is_active
ORDER BY c.name;

-- 3. Verify CLOSED and URGENT historical evidence counts
SELECT
  COUNT(*) FILTER (WHERE status = 'CLOSED') AS closed_count,
  COUNT(*) FILTER (WHERE priority = 'URGENT') AS urgent_count
FROM maintenance_requests;
```
