# CampuFix — Implementation Status

## Current Project Status

Status: IN PROGRESS

Current phase: P08 — Request Workflow

Last completed phase: P07 — Maintenance Requests

Last verified commit: Pending

## Phase Tracking

| Phase | Name | Status |
|---|---|---|
| P01 | Project Foundation | COMPLETE |
| P02 | Supabase and Database | COMPLETE |
| P03 | Authentication Foundation | COMPLETE |
| P04 | Email and Account Lifecycle | COMPLETE |
| P05 | Authorization and Security | COMPLETE |
| P06 | Reference Data | COMPLETE |
| P07 | Maintenance Requests | COMPLETE |
| P08 | Request Workflow | NOT STARTED |
| P09 | Frontend API Integration | NOT STARTED |
| P10 | End-to-End Verification | NOT STARTED |

Allowed statuses:
- NOT STARTED
- IN PROGRESS
- BLOCKED
- COMPLETE

## Completion Rules

A phase is COMPLETE only after its acceptance criteria are met.

Compilation alone is not sufficient.

Record actual test results, including manual functional tests.

## Latest Checkpoint

Date: 2026-11-04
Current phase: P08 — Request Workflow (NOT STARTED)
Last completed phase: P07 — Maintenance Requests
Commit: Pending
Implemented (P07):
- Maintenance requests backend module (`backend/src/modules/maintenance-requests/`):
  - Request validation schemas (`maintenance-request.schema.ts`):
    - `createMaintenanceRequestSchema`: validates required trimmed `title` (1–200 chars), `description` (1–2000 chars), `categoryId` (UUID), `campusId` (UUID), optional/nullable `blockId`, `floorId`, `roomId` (UUIDs), and `additionalLocationDetails` (≤500 chars), while stripping any untrusted browser identity or workflow fields (`requesterId`, `requester`, `status`, `priority`, `assignedTechnicianId`).
    - `cancelMaintenanceRequestSchema`: validates optional cancellation `note` (≤500 chars).
    - `listRequestsQuerySchema`: validates `status`, `priority`, `campusId`, `blockId`, `floorId`, `roomId`, `categoryId`, `requesterId` (ADMIN only), `assignedTechnicianId` (ADMIN only), `search`, `page`, and `limit`.
  - Request authorization (`maintenance-request.auth.ts`):
    - `assertCanCreateRequest`: enforces that only an active `STUDENT_STAFF` user can submit a maintenance request (`403 FORBIDDEN` for `ADMIN` and `TECHNICIAN`).
    - `assertRequestOwnership`, `assertTechnicianAssignment`, `assertRequestReadAccess`, `buildRequestAccessWhere`.
  - Request creation (`createMaintenanceRequest` & `POST /api/v1/requests`):
    - Strictly derives `requesterId` from the authenticated user profile (`actor.id`).
    - Validates active `MaintenanceCategory` (`400 INVALID_CATEGORY`) and active location hierarchy (`Campus → Block → Floor → Room` via `validateLocationHierarchy`, `400 INVALID_LOCATION_HIERARCHY`).
    - Atomically creates the `MaintenanceRequest` (`status: SUBMITTED`, `priority: null`, `assignedTechnicianId: null`) and initial `RequestStatusHistory` (`previousStatus: null`, `newStatus: SUBMITTED`), and records an `AuditLog` (`REQUEST_CREATED`).
  - Request retrieval, filtering & pagination (`listAccessibleRequests` & `GET /api/v1/requests`, `getAccessibleRequestById` & `GET /api/v1/requests/:requestId`):
    - Enforces role-based scoping (`STUDENT_STAFF` own requests only, `ADMIN` all requests with reporter identity, `TECHNICIAN` assigned requests only with technician-safe DTOs), filtering across location/status/priority/category/search, and deterministic pagination (`orderBy: [{ createdAt: "desc" }, { id: "desc" }]`).
  - Eligible request cancellation (`cancelMaintenanceRequest` & `POST /api/v1/requests/:requestId/cancel`):
    - Enforces request ownership (`STUDENT_STAFF` owner only; `403 FORBIDDEN` for other students, technicians, or admins).
    - Restricts cancellation to eligible pre-work statuses (`SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `ASSIGNED`) and rejects non-cancellable statuses (`IN_PROGRESS`, `RESOLVED`, `CLOSED`, `REJECTED`, `CANCELLED`) with `400 INVALID_STATUS_TRANSITION`.
    - Atomically transitions status to `CANCELLED`, creates a `RequestStatusHistory` record (`previousStatus → CANCELLED`), and records an `AuditLog` (`REQUEST_CANCELLED`).
- Frontend maintenance requests interface (`frontend/src/types/maintenance-request.ts`, `frontend/src/lib/api.ts`, `frontend/src/pages/RequestsPage.tsx`, `frontend/src/App.tsx`, `frontend/src/components/Layout.tsx`, `frontend/src/pages/StatusPage.tsx`):
  - Connected `/requests` screen supporting request submission (for `STUDENT_STAFF` using `LocationSelector`), role-scoped request listing with filters/search/pagination, detail & status history inspection, and native `<dialog>` confirmation for eligible request cancellation.
- Updated documentation: `shared/API_CONTRACT.md`, `shared/openapi.yaml`, `backend/internal/ARCHITECTURE.md`, `backend/internal/IMPLEMENTATION_STATUS.md`.

Automated tests:
- Backend Vitest: 70/70 passing across 7 test files (`app.test.ts`, `database.test.ts`, `auth.test.ts`, `lifecycle.test.ts`, `authorization.test.ts`, `reference-data.test.ts`, and new `maintenance-requests.test.ts`).
- Backend `npm --prefix backend run typecheck` and `npm --prefix backend run build`: passed.
- Frontend `npm --prefix frontend run build`: passed.

Manual & functional verification:
- Verified `POST /api/v1/requests` creates a `MaintenanceRequest` in Supabase PostgreSQL with `status: SUBMITTED`, `requesterId` derived from the authenticated `STUDENT_STAFF` profile, and an initial `RequestStatusHistory` entry (`previousStatus: null, newStatus: SUBMITTED`).
- Verified optional location levels (campus-only outdoor areas, campus+block+floor common areas without a room, and full room hierarchy) and rejection of missing/whitespace title or description (`400 VALIDATION_ERROR`), invalid/inactive category (`400 INVALID_CATEGORY`), and invalid/inactive/mismatched/skipped location hierarchy (`400 INVALID_LOCATION_HIERARCHY`).
- Verified role-based listing, filtering (`status`, `priority`, `campusId`, `blockId`, `categoryId`, `search`), and pagination (`page`, `limit`, `total`, `totalPages`) across `STUDENT_STAFF`, `ADMIN`, and `TECHNICIAN`.
- Verified owner cancellation (`POST /api/v1/requests/:requestId/cancel`) succeeds from `SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, and `ASSIGNED`, records status history and audit log, and is rejected with `400 INVALID_STATUS_TRANSITION` from `IN_PROGRESS`, `RESOLVED`, `CLOSED`, `REJECTED`, and `CANCELLED`.

Security checks:
- Unauthenticated access to `POST /api/v1/requests`, `GET /api/v1/requests`, `GET /api/v1/requests/:requestId`, and `POST /api/v1/requests/:requestId/cancel` is rejected with `401 UNAUTHORIZED`.
- Spoofed `requesterId`, `requester`, `status`, `priority`, and `assignedTechnicianId` fields in `POST /api/v1/requests` are stripped and ignored; `requesterId` is always derived from the authenticated user.
- `ADMIN` and `TECHNICIAN` are rejected with `403 FORBIDDEN` when attempting to create or cancel requests.
- Cross-user request detail and cancellation attempts by another `STUDENT_STAFF` user are rejected with `403 FORBIDDEN`.
- `TECHNICIAN` can only access assigned requests (`403 FORBIDDEN` on unassigned or other-technician requests) and receives `TechnicianMaintenanceRequestDto` with zero reporter identity fields.

Known issues / limitations:
- SMTP and Supabase redirect URL notes from P04 remain unchanged (Gmail free tier ~500/day limit; `EMAIL_VERIFICATION_REQUIRED=false` by default per DECISIONS.md).
- Administrative and technician workflow transitions (`review`, `approve`, `reject`, `priority`, `assign`, `reassign`, `start`, `resolve`, `close`) are slated for P08, and full frontend workflow integration is slated for P09.
- `npm audit` reports 4 high-severity advisories in existing dependencies (not investigated).

Next action: P08 — Request Workflow.
