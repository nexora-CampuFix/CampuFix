# CampuFix — Technical Architecture

## 1. Architecture Style

Modular monolith.

The application contains:
- React frontend.
- Express backend.
- PostgreSQL database.
- Supabase Auth.

Do not introduce microservices for the MVP.

## 2. Technology Stack

Frontend:
- React
- TypeScript
- Vite
- Tailwind CSS
- React Router
- Supabase JS client
- Fetch API

Backend:
- Node.js
- Express
- TypeScript
- Prisma
- Zod

Infrastructure:
- Supabase Auth
- Supabase PostgreSQL

Testing:
- Vitest
- Supertest
- Manual browser testing

## 3. Request Flow

1. User authenticates through Supabase Auth.
​2. Supabase returns an access token.
3. Frontend sends the token as:
   Authorization: Bearer <token>
4. Express verifies the JWT using supported Supabase tooling.
5. Express retrieves the trusted application profile and role.
6. Express validates the request.
7. Express enforces ownership, role, assignment, and workflow rules.
8. Prisma accesses PostgreSQL.
9. Express returns a role-appropriate DTO.
10. React displays the response.

## 4. Suggested Backend Modules

- auth
- users
- campuses
- locations
- categories
- maintenance-requests
- assignments
- workflow
- audit

Each module should separate:
- Routes
- Controllers
- Services
- Validation schemas
- DTOs
- Tests

Avoid unnecessary abstractions.

## 5. Frontend Structure

Suggested organization:

client/src/
- app/
- components/
- features/
  - auth/
  - requests/
  - admin/
  - technician/
  - reference-data/
- hooks/
- lib/
- routes/
- types/

Keep API communication in a centralized API layer.

## 6. Authentication and Authorization

Supabase Auth authenticates users.

CampuFix application profiles determine roles.

Do not trust user-editable metadata for privileged roles.

Public registration creates STUDENT / STAFF only.

The backend is the authority for permissions.

### Token Handling & Fail-Closed Middleware

- **Bearer Extraction (`backend/src/middleware/auth.middleware.ts`):** `authenticate` extracts the `Authorization: Bearer <token>` header and fails closed with `401 UNAUTHORIZED` if missing or malformed.
- **Trusted Verification (`backend/src/modules/auth/auth.service.ts`):** `verifyAccessToken` delegates verification to `supabase.auth.getUser(token)`, rejecting expired, forged, or revoked tokens with `401 UNAUTHORIZED`. `setTokenVerifier` / `resetTokenVerifier` are provided strictly for isolated automated tests.
- **Email Eligibility & Account Status:** When `EMAIL_VERIFICATION_REQUIRED=true`, unverified accounts (`email_confirmed_at` / `confirmed_at` absent) are rejected with `403 EMAIL_NOT_VERIFIED`. Suspended profiles (`AccountStatus.SUSPENDED`) are rejected with `403 ACCOUNT_SUSPENDED`.
- **Server-Side Role Lookup (`backend/src/middleware/authorize.ts`):** `getAuthenticatedProfile` and `requireRole` / `requireAdmin` / `requireTechnician` / `requireStudentStaff` read the role exclusively from the database `UserProfile` attached to `req.userProfile`, ignoring any role claims in `user_metadata` or `app_metadata`, and fail closed with `401` / `403`.

## 7. Database Access

Prisma is the schema and migration owner.

Do not introduce a competing schema migration system.

Use environment variables for database credentials.

Use the appropriate Supabase connection mode for the deployment environment.

Verify current Supabase and Prisma connection requirements before configuring
direct connections or poolers.

## 8. API Security

- Validate all inputs.
- Authenticate protected routes.
- Authorize every protected operation.
- Enforce ownership in backend queries.
- Enforce technician assignment.
- Use role-specific DTOs.
- Never return raw Prisma entities.
- Avoid leaking private fields in errors or logs.
- Use pagination for potentially large lists.
- Apply sensible request rate limits:
  - `authRateLimiter` (`30 req/min` per IP) on `/api/v1/auth/*` routes.
  - `apiRateLimiter` (`200 req/min` per IP) on `/api/v1/*`.
  - `requestsRateLimiter` (`60 req/min` per authenticated `user:<id>` key, mounted after `authenticate`) on `/api/v1/requests/*`.
  - `X-Forwarded-For` is ignored unless Express `trust proxy` is explicitly enabled, preventing header-spoofing bypasses.

## 9. Reporter Privacy

Admin responses may contain reporter identity.

Student/staff responses contain only their own request data.

Technician responses must omit reporter identity fields entirely.

Do not fetch a raw request object and rely on frontend hiding.

Implemented in P05 (`backend/src/modules/maintenance-requests/`):
- Explicit Prisma `select` definitions (`TECHNICIAN_REQUEST_SELECT`, `STUDENT_REQUEST_SELECT`, `ADMIN_REQUEST_SELECT`) ensure technician queries never select `requesterId`, `requester`, or status history `actorUserId`/`actor` (preventing requester ID leakage via initial `SUBMITTED` history rows).
- Technician search queries (`buildRequestAccessWhere`) search only `title`, `description`, and `additionalLocationDetails` within assigned requests, never matching reporter name or email.
- Role-specific DTO mappers (`toTechnicianMaintenanceRequestDto`, `toStudentMaintenanceRequestDto`, `toAdminMaintenanceRequestDto`) enforce strict output shapes.

Implemented in P06 (`backend/src/modules/reference-data/` and `frontend/src/features/reference-data/`):
- Reference data module managing `Campus`, `Block`, `Floor`, `Room`, and `MaintenanceCategory` with explicit Prisma `select` clauses, DTO mappers, Zod schemas, admin-only write enforcement (`requireAdmin`), and audit log recording (`CAMPUS_CREATED`/`UPDATED`, `BLOCK_CREATED`/`UPDATED`, `FLOOR_CREATED`/`UPDATED`, `ROOM_CREATED`/`UPDATED`, `CATEGORY_CREATED`/`UPDATED`).
- `validateLocationHierarchy` (`POST /api/v1/locations/validate`) enforces strict `Campus → Block → Floor → Room` parent-child ownership while keeping lower levels optional (`blockId`, `floorId`, `roomId`) and supporting common areas (corridors, toilets, outdoor areas, shared spaces) via `additionalLocationDetails`.

Implemented in P07 (`backend/src/modules/maintenance-requests/` and `frontend/src/pages/RequestsPage.tsx`):
- `createMaintenanceRequest` (`POST /api/v1/requests`): restricted to active `STUDENT / STAFF`, derives `requesterId` strictly from the authenticated user profile (stripping any untrusted browser identity/workflow fields), validates active category (`INVALID_CATEGORY`) and location hierarchy (`validateLocationHierarchy`), atomically creates the `MaintenanceRequest` (`status: SUBMITTED`) and initial `RequestStatusHistory` (`previousStatus: null, newStatus: SUBMITTED`), and logs `REQUEST_CREATED`.
- `listAccessibleRequests` (`GET /api/v1/requests`) and `getAccessibleRequestById` (`GET /api/v1/requests/:requestId`): enforce role-based query scoping (`STUDENT / STAFF` own requests, `ADMIN` all requests with reporter identity, `TECHNICIAN` assigned requests only with technician-safe DTOs), filtering (`status`, `priority`, `campusId`, `blockId`, `floorId`, `roomId`, `categoryId`, `search`), and deterministic pagination (`orderBy: [{ createdAt: "desc" }, { id: "desc" }]`).
- `cancelMaintenanceRequest` (`POST /api/v1/requests/:requestId/cancel`): restricted to the `STUDENT / STAFF` request owner and eligible pre-work statuses (`SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `ASSIGNED`), atomically transitions to `CANCELLED`, records `RequestStatusHistory`, and logs `REQUEST_CANCELLED`.

Implemented in P08 (`backend/src/modules/maintenance-requests/`):
- Administrative workflow transitions (`assertAdminWorkflowAccess` enforcing `ADMIN` only):
  - `reviewMaintenanceRequest` (`POST /api/v1/requests/:requestId/review`): transitions `SUBMITTED → UNDER_REVIEW`, records `RequestStatusHistory`, and logs `REQUEST_REVIEWED`.
  - `approveMaintenanceRequest` (`POST /api/v1/requests/:requestId/approve`): transitions `UNDER_REVIEW → APPROVED`, records `RequestStatusHistory`, and logs `REQUEST_APPROVED`.
  - `rejectMaintenanceRequest` (`POST /api/v1/requests/:requestId/reject`): transitions `SUBMITTED | UNDER_REVIEW → REJECTED`, records `RequestStatusHistory`, and logs `REQUEST_REJECTED`.
  - `updateMaintenanceRequestPriority` (`PATCH /api/v1/requests/:requestId/priority`): sets `LOW | MEDIUM | HIGH | URGENT` on active requests (`SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `ASSIGNED`, `IN_PROGRESS`), and logs `REQUEST_PRIORITY_UPDATED`.
  - `assignTechnicianToRequest` (`POST /api/v1/requests/:requestId/assign`): validates target user is an active `TECHNICIAN` (`INVALID_TECHNICIAN`), transitions `APPROVED → ASSIGNED`, sets `assignedTechnicianId`, records `AssignmentHistory` (`null → newTechnicianId`) and `RequestStatusHistory`, and logs `REQUEST_ASSIGNED`.
  - `reassignTechnicianForRequest` (`POST /api/v1/requests/:requestId/reassign`): validates target user is a different active `TECHNICIAN` (`INVALID_TECHNICIAN`), replaces `assignedTechnicianId` on `ASSIGNED | IN_PROGRESS` requests so at most one active technician assignment exists per request, transitions status to `ASSIGNED`, records `AssignmentHistory` (`previousTechnicianId → newTechnicianId`) and `RequestStatusHistory`, and logs `REQUEST_REASSIGNED`.
  - `closeMaintenanceRequest` (`POST /api/v1/requests/:requestId/close`): verifies resolved work and transitions `RESOLVED → CLOSED`, sets `closedAt`, records `RequestStatusHistory`, and logs `REQUEST_CLOSED`.
- Technician workflow transitions (`assertAssignedTechnicianForRequest` & `assertTechnicianAssignment` enforcing currently assigned `TECHNICIAN` only and returning `TechnicianMaintenanceRequestDto` with zero reporter identity):
  - `startMaintenanceWork` (`POST /api/v1/requests/:requestId/start`): transitions `ASSIGNED → IN_PROGRESS`, records `RequestStatusHistory`, and logs `REQUEST_WORK_STARTED`.
  - `resolveMaintenanceRequest` (`POST /api/v1/requests/:requestId/resolve`): validates required `resolutionNotes`, transitions `IN_PROGRESS → RESOLVED` (keeping `closedAt: null` so `RESOLVED` is distinct from `CLOSED`), records `RequestStatusHistory`, and logs `REQUEST_RESOLVED`.

Implemented in P09 (`frontend/src/`):
- Centralized API client (`frontend/src/lib/api.ts`) connecting all authentication, profile, user directory, technician invitation, reference data, maintenance request, and request workflow endpoints.
- Role-specific UI components and screens:
  - `RequestsPage.tsx`: unified role-aware maintenance requests screen supporting `STUDENT / STAFF` request submission and eligible pre-work cancellation, filtering, pagination, and detail inspection with status and assignment history.
  - `AdminRequestWorkflowPanel.tsx`: administrative workflow controls for `review`, `approve`, `reject`, `priority` (`LOW`, `MEDIUM`, `HIGH`, `URGENT`), active technician `assign` and `reassign`, and resolved work verification/closure (`close`).
  - `TechnicianWorkflowPanel.tsx`: assigned-technician workflow controls for `start` and `resolve` (with required `resolutionNotes` validation) that strictly omit all reporter identity fields.
  - `AdminUsersPage.tsx` and `AcceptInvitationPage.tsx`: administrator technician invitation creation, user account status management, and single-use invitation token validation/acceptance.
  - `ProfilePage.tsx`: session verification (`GET /api/v1/auth/me`) and display name updates (`PATCH /api/v1/users/me`).

Implemented in P10 (`backend/tests/e2e-verification.test.ts` and `backend/internal/DEVELOPMENT_GUIDE.md`):
- End-to-end verification test suite executing the full 16-step maintenance request lifecycle using separate real Supabase Auth accounts (`STUDENT / STAFF`, `ADMIN`, `TECHNICIAN A`, `TECHNICIAN B`, and a second `STUDENT / STAFF` account for cross-user access verification), alongside rejection, cancellation before work starts, technician reassignment, invalid transitions, account suspension, invalid tokens, unauthorized role access, and technician response privacy inspection.

## 10. Testing Architecture

Use:
- Unit tests for services and business rules.
- Integration tests for Express endpoints.
- Database integration tests for persistence.
- Authorization tests for each role.
- Manual browser tests.
- End-to-end workflow tests.

## 11. Secrets

Never expose:
- Supabase service-role key.
- Database password.
- SMTP credentials.
- JWT signing secrets.
- Private API keys.

Only public Supabase configuration intended for browser use may be exposed.
