# Source Item 37: Private Image Attachments, Content Validation & Scoped Access Verification

## 1. Scope & Safety Guarantee
- **Expected work:** Enforce max 5 private image files per maintenance request, max 5 MB per file, strict content validation, and scoped download access.
- **Isolation & Scope:** No production migration, no deployment, no live database/Supabase mutations, and no scope expansion. All verification runs strictly in isolated fixture mode and read-only inspection.

## 2. Backend Implementation & Configuration Evidence

| Requirement | Implementation Reference | Enforced Behavior |
| :--- | :--- | :--- |
| Metadata persistence | `backend/prisma/schema.prisma` (`RequestAttachment`) | Stores `id`, `requestId`, `uploaderId`, `originalName`, `mimeType`, `sizeBytes`, unique `storageKey`, `createdAt` with `onDelete: Cascade`. |
| Max 5 files / request | `backend/src/modules/maintenance-requests/maintenance-request.attachments.ts` (`MAX_ATTACHMENTS_PER_REQUEST = 5`) | Enforced in `uploadAttachmentsSchema` (batch <= 5) and cumulatively against existing `prisma.requestAttachment.count({ where: { requestId } })` (`400 ATTACHMENT_LIMIT_EXCEEDED`). |
| Max 5 MB / file | `backend/src/modules/maintenance-requests/maintenance-request.attachments.ts` (`MAX_ATTACHMENT_SIZE_BYTES = 5 * 1024 * 1024`) | Enforced on decoded byte length (`400 ATTACHMENT_TOO_LARGE`); route-level `express.json({ limit: "35mb" })` in `maintenance-request.routes.ts`. |
| Content validation | `maintenance-request.attachments.ts` (`ALLOWED_IMAGE_MIME_TYPES`, `detectVerifiedImageMime`) | Allowlists `image/jpeg`, `image/jpg`, `image/png`, `image/webp` (`400 INVALID_ATTACHMENT_TYPE`), rejects empty buffers, and verifies JPEG (`FF D8 FF`), PNG (`89 50 4E 47 0D 0A 1A 0A`), and WEBP (`RIFF....WEBP`) magic bytes (`400 INVALID_ATTACHMENT_CONTENT`). |
| Scoped upload / download / delete | `maintenance-request.routes.ts`, `maintenance-request.auth.ts`, `maintenance-request.attachments.ts`, `maintenance-request.controller.ts` | All routes require `authenticate` + `requestsRateLimiter`. Upload: owner (`STUDENT`/`STAFF`) only (`allowAdmin: false`). Download: `ADMIN`, owning requester, or assigned `TECHNICIAN` only (`assertRequestReadAccess`), scoped by `{ id: attachmentId, requestId }`, served with `X-Content-Type-Options: nosniff`. Delete: owner or `ADMIN` only. |
| Private storage & rollback | `maintenance-request.attachments.ts` (`AttachmentStorage`, `localPrivateAttachmentStorage`) | Uses `path.basename(storageKey)` in private directory `backend/storage/attachments` (gitignored, not exposed via `express.static`). On storage write or DB transaction failure, all written keys are cleaned up and `500 ATTACHMENT_UPLOAD_FAILED` is returned. |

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
   - **Operational check (before marking Supabase environment compliant):** Run the read-only query above in the Supabase SQL Editor (or check **Storage -> Buckets** in the Supabase Dashboard) and confirm **0 buckets have `public = true`**.

## 4. Isolated Storage, Validation & Ownership Test Evidence
Created [`backend/tests/request-attachments.isolated.test.ts`](../../backend/tests/request-attachments.isolated.test.ts) using mocked Prisma and an isolated in-memory `AttachmentStorage` (zero live DB or network calls).

### Covered Cases (13 isolated tests)
- **Content, Size, and Count Validation (6 tests):** valid JPEG/PNG/WEBP upload & private URL contract; unsupported MIME rejection (`image/svg+xml`, `application/pdf`, `image/gif`); spoofed non-image bytes rejection; empty payload rejection; exact 5 MB accepted vs. 5 MB + 1 byte rejected; batch > 5 rejected and cumulative existing + new > 5 rejected (while cumulative == 5 succeeds).
- **Ownership & Cross-User Scoped Access (5 tests):** upload denied for unrelated student, admin, assigned technician, and suspended owner; download allowed for owner, assigned technician, and admin while denied (`403`) for unrelated student, unassigned technician, and suspended owner; cross-request `attachmentId` returns `404`; delete allowed for owner and admin (removing stored bytes) and denied for unrelated student and technician; unauthenticated HTTP `GET` returns `401`.
- **Storage Failure Rollback & Cleanup (2 tests):** partial storage write outage cleans up previously written keys without creating DB rows; DB transaction failure cleans up all written keys.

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

 ✓ backend/tests/request-contract.isolated.test.ts (6 tests) 18ms
stderr | backend/tests/request-attachments.isolated.test.ts
◇ injected env (0) from .env

stdout | backend/tests/request-attachments.isolated.test.ts > Source Item 37: Isolated Private Attachment Storage, Validation & Ownership > 2. Ownership & Cross-User Scoped Access > rejects unauthenticated HTTP download requests with 401
[GET] /api/v1/requests/11111111-1111-4111-8111-111111111111/attachments/22222222-2222-4222-8222-222222222222 401 - 5ms

 ✓ backend/tests/request-attachments.isolated.test.ts (13 tests) 67ms

 Test Files  2 passed (2)
      Tests  19 passed (19)
   Start at  10:28:55
   Duration  4.60s (import 87%, transform 11%, tests 2%, worker 1%)

> backend@1.0.0 typecheck
> tsc --noEmit
```
