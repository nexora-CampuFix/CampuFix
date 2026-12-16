# SCRUM-56: Request API & DB Contract Readiness (Beta 1.0 Baseline)

## 1. Purpose
Validate and freeze the Beta 1.0 Maintenance Request API, Prisma schema, Zod validation rules, `CF-YYYY-NNNNNN` ticket numbering, attachment constraints, and role-specific DTOs against the current repository using isolated fixtures.

## 2. Frozen Beta 1.0 Endpoints (`backend/src/modules/maintenance-requests/maintenance-request.routes.ts`)
All routes require `authenticate` (Bearer JWT) and `requestsRateLimiter`:
- `POST /api/v1/requests` — Create request (`STUDENT`, `STAFF` only via `assertCanCreateRequest`)
- `GET /api/v1/requests` — Paginated list (role-scoped via `buildRequestAccessWhere`)
- `GET /api/v1/requests/:requestId` — Single request detail (`assertRequestReadAccess`)
- `POST /api/v1/requests/:requestId/cancel` — Owner cancellation (`SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `ASSIGNED`)
- `POST /api/v1/requests/:requestId/review` — Admin -> `UNDER_REVIEW`
- `POST /api/v1/requests/:requestId/approve` — Admin -> `APPROVED` (optional `priority`)
- `POST /api/v1/requests/:requestId/reject` — Admin -> `REJECTED` (from `SUBMITTED` or `UNDER_REVIEW`)
- `PATCH /api/v1/requests/:requestId/priority` — Admin priority update (`LOW | MEDIUM | HIGH`)
- `POST /api/v1/requests/:requestId/assign` — Admin -> `ASSIGNED`
- `POST /api/v1/requests/:requestId/reassign` — Admin technician reassignment (`ASSIGNED`, `IN_PROGRESS`)
- `POST /api/v1/requests/:requestId/start` — Assigned Technician -> `IN_PROGRESS`
- `POST /api/v1/requests/:requestId/resolve` — Assigned Technician -> `RESOLVED` (requires `resolutionNotes`, 1–2000 chars)
- `POST /api/v1/requests/:requestId/close` — Admin (disabled post-resolution transition; rejects with `400 INVALID_STATUS_TRANSITION`)
- `POST /api/v1/requests/:requestId/attachments` — Upload 1–5 images (route-level `express.json({ limit: "35mb" })`, lifecycle-locked)
- `GET /api/v1/requests/:requestId/attachments/:attachmentId` — Private authenticated download (read-only access retained on locked/terminal requests)
- `PUT /api/v1/requests/:requestId/attachments/:attachmentId` — Replace single image (route-level `express.json({ limit: "10mb" })`, owner-only while eligible)
- `DELETE /api/v1/requests/:requestId/attachments/:attachmentId` — Owner (while eligible) or Admin delete
- `GET /api/v1/requests/:requestId/status-history` & `GET /api/v1/requests/:requestId/assignment-history`

## 3. Validation, Numbering & Attachment Contract Rules
- **Create Payload (`createMaintenanceRequestSchema`):**
  - `title`: trimmed string, 5–120 chars (required)
  - `description`: trimmed string, 20–2000 chars (required)
  - `categoryId`, `campusId`, `blockId`: valid UUIDs (required)
  - `floorId`, `roomId`: optional/nullable UUIDs (`""` -> `null`)
  - `additionalLocationDetails`: optional/nullable trimmed string, max 500 chars
  - `idempotencyKey`: optional trimmed string, 1–128 chars (`@@unique([requesterId, idempotencyKey])`)
  - **Security:** `requesterId`, `status`, and `priority` are never accepted from the client; `status` initializes to `SUBMITTED`, `priority` defaults to `MEDIUM`.
- **Ticket Numbering (`maintenance-request.service.ts`):**
  - Uses PostgreSQL sequence `maintenance_request_number_seq` inside `prisma.$transaction`:
  - Format: `CF-${UTC_YEAR}-${String(seqValue).padStart(6, "0")}` (e.g., `CF-2026-000001`), enforced `@unique` on `maintenance_requests.request_number`.
- **Attachment Rules (`maintenance-request.attachments.ts`):**
  - Max `5` attachments per request (`MAX_ATTACHMENTS_PER_REQUEST = 5`).
  - Max `5 MB` (`5 * 1024 * 1024` bytes) per file (`MAX_ATTACHMENT_SIZE_BYTES`).
  - Allowed declared MIME types: `image/jpeg`, `image/jpg`, `image/png`, `image/webp`.
  - Magic-byte verification (`detectVerifiedImageMime`) plus full decoding, safe re-encoding, and EXIF/metadata stripping via `sharp` (`validateAndSanitizeImage`).
  - Requester mutations (`POST`/`PUT`/`DELETE`) are permanently locked (`409 ATTACHMENT_MUTATION_LOCKED`) outside `SUBMITTED`/`UNDER_REVIEW` or once any Admin approval or Technician assignment has ever occurred, guarded atomically with `SELECT ... FOR UPDATE`.
  - Private DTO URL: `/api/v1/requests/${requestId}/attachments/${attachmentId}`.
- **Role-Specific DTO Privacy (`maintenance-request.dto.ts`):**
  - `TechnicianMaintenanceRequestDto`: strictly omits `requesterId`, `requester`, and `actorUserId`/`actor` from `statusHistories` and `assignmentHistories`.
  - `StudentMaintenanceRequestDto`: includes `requesterId` and privacy-safe `statusHistories` (no `actorUserId`).
  - `AdminMaintenanceRequestDto`: includes `requester` (`ReporterIdentityDto`) and full `actor` metadata.

## 4. Isolated Contract Verification & Real Test Output
Created [`backend/tests/request-contract.isolated.test.ts`](../../backend/tests/request-contract.isolated.test.ts) using isolated/mocked fixtures (zero database connection).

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
