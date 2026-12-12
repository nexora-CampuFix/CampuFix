# Source Item 37 & SCRUM-32 (Backend): Private Image Attachments, Content Validation, Lifecycle Locks & Scoped Access Verification

## 1. Scope & Safety Guarantee
- **Expected work:**
  - **Source Item 37:** Enforce max 5 private image files per maintenance request, max 5 MB per file, strict content validation, and scoped download access.
  - **SCRUM-32 (Backend):** Full image decoding/re-encoding and EXIF/metadata stripping via `sharp`, attachment replacement (`PUT`), permanent requester lifecycle locks after Admin approval or Technician assignment, atomic row-level concurrency guards, and safe failure rollback.
- **Isolation & Scope:** No production migration, no deployment, no live database/Supabase mutations. All verification runs strictly in isolated fixture mode and read-only inspection.

## 2. Backend Implementation & Configuration Evidence

| Requirement | Implementation Reference | Enforced Behavior |
| :--- | :--- | :--- |
| Metadata persistence | `backend/prisma/schema.prisma` (`RequestAttachment`) | Stores `id`, `requestId`, `uploaderId`, `originalName`, `mimeType`, `sizeBytes`, unique `storageKey`, `createdAt` with `onDelete: Cascade`. |
| Max 5 files / request | `backend/src/modules/maintenance-requests/maintenance-request.attachments.ts` (`MAX_ATTACHMENTS_PER_REQUEST = 5`) | Enforced in `uploadAttachmentsSchema` (batch <= 5) and cumulatively inside a row-locked transaction (`SELECT ... FOR UPDATE`) against `requestAttachment.count` (`400 ATTACHMENT_LIMIT_EXCEEDED`). |
| Max 5 MB / file | `maintenance-request.attachments.ts` (`MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024`) | Enforced on decoded raw bytes and re-encoded output (`400 ATTACHMENT_TOO_LARGE`); route-level JSON limits (`35mb` for `POST`, `10mb` for `PUT`) in `maintenance-request.routes.ts` & `app.ts`. |
| Content validation, decoding & metadata stripping | `maintenance-request.attachments.ts` (`ALLOWED_IMAGE_MIME_TYPES`, `detectVerifiedImageMime`, `validateAndSanitizeImage`) | Allowlists `image/jpeg`, `image/jpg`, `image/png`, `image/webp` (`400 INVALID_ATTACHMENT_TYPE`), rejects empty/corrupted/truncated payloads, verifies magic bytes, decodes with `sharp(..., { failOn: "error" })`, re-encodes to canonical format, and strips EXIF/XMP/IPTC metadata (`400 INVALID_ATTACHMENT_CONTENT`). |
| Lifecycle & permanent historical locks | `maintenance-request.attachments.ts` (`assertRequesterAttachmentMutationAllowed`, `lockRequestRow`) | Requester upload, replace, and delete are permitted **only** when status is `SUBMITTED` or `UNDER_REVIEW`, `assignedTechnicianId === null`, zero prior `APPROVED` rows exist in `request_status_histories`, and zero prior rows exist in `assignment_histories` (`409 ATTACHMENT_MUTATION_LOCKED`). Guarded atomically via `SELECT id FROM "maintenance_requests" WHERE id = $1 FOR UPDATE`. |
| Attachment replacement | `PUT /api/v1/requests/:requestId/attachments/:attachmentId` (`replaceRequestAttachment`) | Owner-only (`allowAdmin: false`) while eligible. Fully validates, decodes, re-encodes, and writes the replacement before updating DB and removing the old file; preserves the existing attachment on any validation or DB failure. |
| Scoped download & delete | `maintenance-request.routes.ts`, `maintenance-request.auth.ts`, `maintenance-request.controller.ts` | All routes require `authenticate` + `requestsRateLimiter`. Download (`GET`): `ADMIN`, owning requester, or assigned `TECHNICIAN` only (`assertRequestReadAccess`), including read-only access on locked/terminal (`RESOLVED`, `REJECTED`, `CANCELLED`) requests, served with `X-Content-Type-Options: nosniff`. Delete (`DELETE`): owner (when unlocked) or `ADMIN`, rolling back DB delete if storage deletion throws an I/O error. |
| Private storage & rollback | `maintenance-request.attachments.ts` (`AttachmentStorage`, `createSupabaseAttachmentStorage`, `supabasePrivateAttachmentStorage`) | Server-generated storage keys (`${requestId}_${uuid}.${ext}`), `path.basename(storageKey)`, private Supabase Storage bucket (`SUPABASE_STORAGE_BUCKET`, default `request-attachments`, enforced `public: false` with 5 MB limit and canonical image MIME allowlist, never exposing public URLs or `express.static`). Partial upload or DB failures clean up all written keys (`500 ATTACHMENT_UPLOAD_FAILED` / `ATTACHMENT_REPLACE_FAILED`). |

## 3. No Public Buckets Verification
1. **Static Codebase Audit:**
   - Verified zero `express.static` mounts in `backend/src/app.ts` or any router.
   - Verified zero Supabase Storage `getPublicUrl` or public bucket configurations in `backend/src/`.
   - Verified `toAttachmentDto` always emits authenticated API paths (`/api/v1/requests/:requestId/attachments/:attachmentId`), never public URLs.
2. **Read-Only Supabase Storage Audit Query:**
   - Added Section 9 to [`backend/scripts/audit-db-security.sql`](../../backend/scripts/audit-db-security.sql):
     ```sql
     SELECT id, name, public, file_size_limit, allowed_mime_types, created_at
     FROM storage.buckets
     ORDER BY name;
     ```
   - **Operational check:** Run the read-only query above in the Supabase SQL Editor (or check **Storage -> Buckets** in the Supabase Dashboard) and confirm **0 buckets have `public = true`**.

## 4. Isolated Storage, Decoding, Lifecycle Lock & Ownership Test Evidence
Updated [`backend/tests/request-attachments.isolated.test.ts`](../../backend/tests/request-attachments.isolated.test.ts) using mocked Prisma (`$transaction` + `$queryRaw` row lock) and an isolated in-memory `AttachmentStorage` (zero live DB or network calls).

### Covered Cases (19 isolated tests)
- **Content Decoding, Re-encoding, Metadata Stripping, Size & Count (6 tests):** real `sharp`-decoded JPEG/PNG/WEBP upload & EXIF stripping verification; corrupted/truncated PNG with valid magic bytes rejected; unsupported MIME (`image/svg+xml`, `application/pdf`, `image/gif`) rejected; spoofed/empty payloads rejected; `> 5 MB` rejected; batch `> 5` and cumulative `> 5` rejected while cumulative `== 5` succeeds.
- **Lifecycle & Permanent Historical Locks (5 tests):** upload/replace/delete allowed in `UNDER_REVIEW`; rejected (`409 ATTACHMENT_MUTATION_LOCKED`) in `APPROVED`, `ASSIGNED`, `IN_PROGRESS`, `RESOLVED`, `REJECTED`, `CANCELLED`; permanently locked if prior `APPROVED` status history or prior `assignmentHistory` exists even when unassigned/`UNDER_REVIEW`; concurrent Admin approval/assignment racing a stale upload rejected under row lock; read-only download retained on `RESOLVED`, `REJECTED`, and `CANCELLED` requests.
- **Ownership & Cross-User Scoped Access (5 tests):** upload/replace denied for unrelated student, admin, assigned technician, and suspended owner; download scoped to owner, assigned technician, and admin while denying unrelated student, unassigned technician, and suspended owner; cross-request `attachmentId` returns `404`; admin delete allowed while denying other students/technicians; unauthenticated HTTP `GET` and `PUT` return `401`.
- **Replacement Safety & Storage Failure Rollback (3 tests):** invalid replacement or DB failure preserves existing attachment and cleans up new file; partial upload storage outage cleans up written keys without DB rows; storage I/O error during delete fails the transaction (`500 ATTACHMENT_DELETE_FAILED`).

### Observed Test Output
**Commands executed:**
```bash
npm --prefix backend exec vitest run tests/request-attachments.isolated.test.ts tests/request-contract.isolated.test.ts
npm --prefix backend run typecheck
```

**Observed output:**
```text
 RUN  v5.1.0 C:/Users/h/Desktop/ALLin1/CampuFix

stderr | backend/tests/request-contract.isolated.test.ts
◇ injected env (0) from .env

 ✓ backend/tests/request-contract.isolated.test.ts (6 tests) 16ms
stderr | backend/tests/request-attachments.isolated.test.ts
◇ injected env (0) from .env

stdout | backend/tests/request-attachments.isolated.test.ts > SCRUM-32 & Item 37: Isolated Private Attachment Storage, Decoding, Lifecycle Locks & Ownership > 3. Ownership & Cross-User Scoped Access > rejects unauthenticated HTTP download and replace requests with 401
[GET] /api/v1/requests/11111111-1111-4111-8111-111111111111/attachments/22222222-2222-4222-8222-222222222222 401 - 4ms

stdout | backend/tests/request-attachments.isolated.test.ts > SCRUM-32 & Item 37: Isolated Private Attachment Storage, Decoding, Lifecycle Locks & Ownership > 3. Ownership & Cross-User Scoped Access > rejects unauthenticated HTTP download and replace requests with 401
[PUT] /api/v1/requests/11111111-1111-4111-8111-111111111111/attachments/22222222-2222-4222-8222-222222222222 401 - 1ms

 ✓ backend/tests/request-attachments.isolated.test.ts (19 tests) 137ms

 Test Files  2 passed (2)
      Tests  25 passed (25)
   Start at  10:39:36
   Duration  2.09s (import 75%, transform 18%, tests 6%, worker 1%)

> backend@1.0.0 typecheck
> tsc --noEmit
```
