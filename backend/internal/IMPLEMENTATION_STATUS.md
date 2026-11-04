# CampuFix — Implementation Status

## Current Project Status

Status: IN PROGRESS

Current phase: P09 — Frontend API Integration

Last completed phase: P08 — Request Workflow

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
| P08 | Request Workflow | COMPLETE |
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
Current phase: P09 — Frontend API Integration (NOT STARTED)
Last completed phase: P08 — Request Workflow
Commit: Pending
Implemented (P08):
- Administrative and technician request workflow in `backend/src/modules/maintenance-requests/`:
  - Workflow authorization (`maintenance-request.auth.ts` & `maintenance-request.service.ts`):
    - `assertAdminWorkflowAccess`: enforces that only an active `ADMIN` user can perform administrative workflow operations (`review`, `approve`, `reject`, `priority`, `assign`, `reassign`, `close`; `403 FORBIDDEN` for `STUDENT_STAFF` and `TECHNICIAN`).
    - `assertAssignedTechnicianForRequest` & `assertTechnicianAssignment`: enforces that only an active `TECHNICIAN` who is the currently assigned technician (`assignedTechnicianId === actor.id`) can start or resolve work (`403 FORBIDDEN` for `ADMIN`, `STUDENT_STAFF`, and unassigned technicians).
  - Workflow validation schemas (`maintenance-request.schema.ts`):
    - `reviewMaintenanceRequestSchema`, `approveMaintenanceRequestSchema`, `rejectMaintenanceRequestSchema`, `updateRequestPrioritySchema`, `assignTechnicianSchema`, `reassignTechnicianSchema`, `startMaintenanceWorkSchema`, `resolveMaintenanceRequestSchema`, `closeMaintenanceRequestSchema`.
    - Strips any untrusted client `status`, `requesterId`, `assignedTechnicianId`, `resolvedAt`, or `closedAt` fields from request bodies.
  - Administrative workflow transitions (`maintenance-request.service.ts`, `maintenance-request.controller.ts`, `maintenance-request.routes.ts`):
    - `POST /api/v1/requests/:requestId/review` (`reviewMaintenanceRequest`): transitions `SUBMITTED → UNDER_REVIEW`, appends `RequestStatusHistory`, and logs `REQUEST_REVIEWED`.
    - `POST /api/v1/requests/:requestId/approve` (`approveMaintenanceRequest`): transitions `UNDER_REVIEW → APPROVED`, appends `RequestStatusHistory`, and logs `REQUEST_APPROVED`.
    - `POST /api/v1/requests/:requestId/reject` (`rejectMaintenanceRequest`): transitions `SUBMITTED | UNDER_REVIEW → REJECTED`, appends `RequestStatusHistory`, and logs `REQUEST_REJECTED`.
    - `PATCH /api/v1/requests/:requestId/priority` (`updateMaintenanceRequestPriority`): sets `LOW | MEDIUM | HIGH | URGENT` on active requests (`SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `ASSIGNED`, `IN_PROGRESS`), and logs `REQUEST_PRIORITY_UPDATED`.
    - `POST /api/v1/requests/:requestId/assign` (`assignTechnicianToRequest`): validates that `technicianId` is an active `TECHNICIAN` (`400 INVALID_TECHNICIAN`), transitions `APPROVED → ASSIGNED`, sets `assignedTechnicianId`, appends `AssignmentHistory` (`null → newTechnicianId`) and `RequestStatusHistory` (`APPROVED → ASSIGNED`), and logs `REQUEST_ASSIGNED`.
    - `POST /api/v1/requests/:requestId/reassign` (`reassignTechnicianForRequest`): validates that `technicianId` is a different active `TECHNICIAN` (`400 INVALID_TECHNICIAN`), replaces `assignedTechnicianId` on `ASSIGNED | IN_PROGRESS` requests so at most one active technician assignment exists per request, transitions status to `ASSIGNED`, appends `AssignmentHistory` (`previousTechnicianId → newTechnicianId`) and `RequestStatusHistory`, and logs `REQUEST_REASSIGNED`.
    - `POST /api/v1/requests/:requestId/close` (`closeMaintenanceRequest`): verifies resolved work and transitions `RESOLVED → CLOSED`, sets `closedAt`, appends `RequestStatusHistory`, and logs `REQUEST_CLOSED`.
  - Technician workflow transitions:
    - `POST /api/v1/requests/:requestId/start` (`startMaintenanceWork`): transitions `ASSIGNED → IN_PROGRESS`, appends `RequestStatusHistory`, logs `REQUEST_WORK_STARTED`, and returns `TechnicianMaintenanceRequestDto` (with zero reporter identity).
    - `POST /api/v1/requests/:requestId/resolve` (`resolveMaintenanceRequest`): validates required `resolutionNotes` (1–2000 chars), transitions `IN_PROGRESS → RESOLVED` (keeping `closedAt: null` so `RESOLVED` is distinct from `CLOSED`), sets `resolvedAt`, appends `RequestStatusHistory`, logs `REQUEST_RESOLVED`, and returns `TechnicianMaintenanceRequestDto` (with zero reporter identity).
- Updated documentation: `shared/API_CONTRACT.md`, `shared/openapi.yaml`, `backend/internal/ARCHITECTURE.md`, `backend/internal/IMPLEMENTATION_STATUS.md`.

Automated tests:
- Backend Vitest: 78/78 passing across 8 test files (`app.test.ts`, `database.test.ts`, `auth.test.ts`, `lifecycle.test.ts`, `authorization.test.ts`, `reference-data.test.ts`, `maintenance-requests.test.ts`, and new `request-workflow.test.ts`).
- Backend `npm --prefix backend run typecheck` and `npm --prefix backend run build`: passed.
- Frontend `npm --prefix frontend run build`: passed.

Manual & functional verification:
- Verified complete valid lifecycle against live Supabase PostgreSQL: `SUBMITTED → UNDER_REVIEW → APPROVED → Priority (LOW/MEDIUM/HIGH/URGENT) → ASSIGNED (tech1) → Reassigned (tech2) → IN_PROGRESS → RESOLVED (with resolutionNotes and resolvedAt, closedAt=null) → CLOSED (by ADMIN with closedAt)`.
- Verified administrative rejection from both `UNDER_REVIEW` and `SUBMITTED` (`→ REJECTED`) and reassignment from `IN_PROGRESS` (`→ ASSIGNED`).
- Verified invalid state transitions across all 9 workflow endpoints are rejected with `400 INVALID_STATUS_TRANSITION` and leave database state unchanged.
- Verified assignment rules: assigning a `STUDENT_STAFF`, `ADMIN`, `SUSPENDED` technician, non-existent UUID, or reassigning to the already-assigned technician is rejected with `400 INVALID_TECHNICIAN`.
- Verified `status-history` and `assignment-history` endpoints preserve all transitions and reassignments in chronological order.

Security checks:
- Unauthenticated requests to all 9 workflow endpoints (`review`, `approve`, `reject`, `priority`, `assign`, `reassign`, `start`, `resolve`, `close`) are rejected with `401 UNAUTHORIZED`.
- `STUDENT_STAFF` and `TECHNICIAN` are rejected with `403 FORBIDDEN` on all admin-only workflow endpoints (`review`, `approve`, `reject`, `priority`, `assign`, `reassign`, `close` — including verifying that resolved requests cannot be closed by technicians).
- `ADMIN`, `STUDENT_STAFF`, and unassigned `TECHNICIAN` (including a previously assigned technician after reassignment) are rejected with `403 FORBIDDEN` on technician-only endpoints (`start`, `resolve`).
- Spoofed `status` values in workflow request bodies (e.g., `{ status: "CLOSED" }`) are stripped and ignored.
- Technician responses on `start` and `resolve` return `TechnicianMaintenanceRequestDto` with zero reporter identity fields or values.

Known issues / limitations:
- SMTP and Supabase redirect URL notes from P04 remain unchanged (Gmail free tier ~500/day limit; `EMAIL_VERIFICATION_REQUIRED=false` by default per DECISIONS.md).
- Frontend workflow UI integration for admin review/approval/priority/assignment/closure and technician progress/resolution is slated for P09.
- `npm audit` reports 4 high-severity advisories in existing dependencies (not investigated).

Next action: P09 — Frontend API Integration.
