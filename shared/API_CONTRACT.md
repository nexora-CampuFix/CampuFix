# CampuFix — API Contract

## General Rules

Base path:

/api/v1

All protected endpoints require:

Authorization: Bearer <supabase_access_token>

Content-Type: application/json

Use consistent JSON responses.

Never return raw Prisma entities.

All endpoint permissions must be enforced by the backend.

## Standard Success Response

```json
{
  "data": {},
  "meta": {}
}
```

The meta property may be omitted when unnecessary.

## Standard Error Response

```json
{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error message"
  }
}
```

Do not expose stack traces, database errors, tokens, or secrets.

## System & Health Endpoints (Implemented)

### GET /api/health or GET /api/v1/health

Public health check endpoint to verify backend status.

**Success Response (200 OK):**
```json
{
  "status": "ok",
  "success": true,
  "message": "CampuFix Backend is running!",
  "timestamp": "2026-11-02T19:40:00.000Z",
  "service": "campufix-api",
  "data": {
    "status": "ok",
    "uptime": 12.34
  }
}
```

### GET /api/v1/health/db

Database connectivity check endpoint.

**Success Response (200 OK):**
```json
{
  "status": "ok",
  "success": true,
  "message": "Database connection successful",
  "data": {
    "database": "connected"
  }
}
```

**Degraded Response (503 Service Unavailable):**
```json
{
  "status": "degraded",
  "success": false,
  "message": "DATABASE_URL is not configured",
  "data": {
    "database": "disconnected"
  }
}
```

## Authentication (Implemented in P03)

Supabase Auth handles registration and login, coordinated with CampuFix user profile creation.

### POST /api/v1/auth/register

Public registration for students and staff. Accepts optional `"role": "STUDENT" | "STAFF"` (defaults to `STUDENT`). Attempting to pass a privileged role (`ADMIN` or `TECHNICIAN`) returns `403 FORBIDDEN_ROLE_SELECTION`.

**Request Body:**
```json
{
  "email": "student@example.com",
  "password": "Password123!",
  "displayName": "Alex Morgan"
}
```

**Success Response (201 Created):**
```json
{
  "data": {
    "profile": {
      "id": "uuid",
      "authUserId": "supabase-auth-uuid",
      "email": "student@example.com",
      "displayName": "Alex Morgan",
      "role": "STUDENT",
      "accountStatus": "ACTIVE",
      "createdAt": "2026-11-03T14:00:00.000Z",
      "updatedAt": "2026-11-03T14:00:00.000Z"
    },
    "session": {
      "accessToken": "<supabase_jwt>",
      "refreshToken": "<supabase_refresh_token>",
      "expiresIn": 3600,
      "expiresAt": 1793530000
    },
    "emailConfirmationRequired": false
  }
}
```

### POST /api/v1/auth/login

Authenticates a user with email and password via Supabase Auth and returns the session tokens alongside the trusted CampuFix profile.

**Request Body:**
```json
{
  "email": "student@example.com",
  "password": "Password123!"
}
```

**Success Response (200 OK):**
```json
{
  "data": {
    "profile": {
      "id": "uuid",
      "authUserId": "supabase-auth-uuid",
      "email": "student@example.com",
      "displayName": "Alex Morgan",
      "role": "STUDENT",
      "accountStatus": "ACTIVE",
      "createdAt": "2026-11-03T14:00:00.000Z",
      "updatedAt": "2026-11-03T14:00:00.000Z"
    },
    "session": {
      "accessToken": "<supabase_jwt>",
      "refreshToken": "<supabase_refresh_token>",
      "expiresIn": 3600,
      "expiresAt": 1793530000
    }
  }
}
```

### POST /api/v1/auth/logout

Authenticated (`Authorization: Bearer <supabase_access_token>`). Revokes the active Supabase session without relinking or mutating profile identity. Returns `200 { data: { message: "Logged out successfully" } }` or `401 UNAUTHORIZED`.

### GET /api/v1/auth/me

Verifies the `Authorization: Bearer <supabase_access_token>` header using Supabase Auth and returns the authenticated CampuFix profile.

**Success Response (200 OK):**
```json
{
  "data": {
    "user": {
      "id": "uuid",
      "authUserId": "supabase-auth-uuid",
      "email": "student@example.com",
      "displayName": "Alex Morgan",
      "role": "STUDENT",
      "accountStatus": "ACTIVE",
      "createdAt": "2026-11-03T14:00:00.000Z",
      "updatedAt": "2026-11-03T14:00:00.000Z"
    }
  }
}
```

## Users (Implemented in P03 & P05)

### GET /api/v1/users/me

Returns the current authenticated user's CampuFix profile (same response shape as `GET /api/v1/auth/me`).

### PATCH /api/v1/users/me

Allows an authenticated active user to update their own `displayName`. Attempting to pass `role` or `accountStatus` is rejected with `403 FORBIDDEN`.

### GET /api/v1/users (also `/api/v1/admin/users`)

ADMIN only (`401` unauthenticated, `403` non-admin). Supports query parameters `role`, `accountStatus`, `search`, `page`, `limit`. Returns `{ data: { users: UserProfileDto[] }, meta }`.

### GET /api/v1/users/:userId

Accessible by the account owner (`userId === currentUser.id`) or `ADMIN` (`403 FORBIDDEN` for cross-user access by non-admins). Returns `{ data: { user: UserProfileDto } }`.

### PATCH /api/v1/users/:userId/status

ADMIN only (`403 FORBIDDEN` for non-admins). Body: `{ "accountStatus": "ACTIVE" | "SUSPENDED" }`.
- Administrators cannot suspend their own account (`400 CANNOT_SUSPEND_SELF`).
- Cannot suspend the last active administrator (`400 LAST_ADMIN_REQUIRED`).
- Preserves all historical records (`MaintenanceRequest`, `RequestStatusHistory`, `AssignmentHistory`, `AuditLog`).
- Records an `AuditLog` (`USER_SUSPENDED` / `USER_ACTIVATED`).

## Admin Dashboard (Implemented)

### GET /api/v1/admin/dashboard/overview

ADMIN only (`401 UNAUTHORIZED` if unauthenticated, `403 FORBIDDEN` for non-admin roles, `403 ACCOUNT_SUSPENDED` for suspended accounts). Returns aggregate maintenance request counts grouped by `RequestStatus` and the overall total.

**Success Response (200 OK):**
```json
{
  "data": {
    "overview": {
      "total": 42,
      "counts": {
        "SUBMITTED": 5,
        "UNDER_REVIEW": 3,
        "APPROVED": 4,
        "ASSIGNED": 6,
        "IN_PROGRESS": 8,
        "RESOLVED": 10,
        "REJECTED": 2,
        "CANCELLED": 4
      }
    }
  }
}
```

## Admin Reports (Implemented)

### GET /api/v1/admin/reports

ADMIN only (`401 UNAUTHORIZED` if unauthenticated, `403 FORBIDDEN` for non-admin roles, `403 ACCOUNT_SUSPENDED` for suspended accounts). Read-only formal reporting endpoint that aggregates persisted maintenance requests, reference data, and durable `RequestStatusHistory` events without returning requester personal data or attachment content.

**Query Parameters (all optional, combined consistently across every aggregate):**
- `startDate` (`YYYY-MM-DD` UTC start-of-day or ISO-8601 datetime with timezone; filters `MaintenanceRequest.createdAt >= startDate`)
- `endDate` (`YYYY-MM-DD` UTC end-of-day or ISO-8601 datetime with timezone; filters `MaintenanceRequest.createdAt <= endDate`; must be `>= startDate`)
- `status` (single, comma-separated, or repeated values from the 8 approved `RequestStatus` values: `SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `ASSIGNED`, `IN_PROGRESS`, `RESOLVED`, `REJECTED`, `CANCELLED`)
- `priority` (single, comma-separated, or repeated values from `LOW`, `MEDIUM`, `HIGH`)
- `categoryId` (UUID of an existing maintenance category; `400 INVALID_CATEGORY` if unknown)
- `campusId` (UUID of an existing campus; `400 INVALID_LOCATION_HIERARCHY` if unknown)
- `blockId` (UUID of an existing building/block; `400 INVALID_LOCATION_HIERARCHY` if unknown or if it does not belong to `campusId`)
- `granularity` (`day` | `week`, default `day`)

**Success Response (200 OK):**
```json
{
  "data": {
    "report": {
      "generatedAt": "2026-12-19T08:30:00.000Z",
      "appliedFilters": {
        "startDate": "2026-12-01T00:00:00.000Z",
        "endDate": "2026-12-19T23:59:59.999Z",
        "statuses": [],
        "priorities": [],
        "categoryId": null,
        "categoryName": null,
        "campusId": null,
        "campusName": null,
        "blockId": null,
        "blockName": null,
        "granularity": "day"
      },
      "total": 12,
      "resolutionSummary": {
        "resolved": 4,
        "unresolved": 6,
        "rejected": 1,
        "cancelled": 1
      },
      "byStatus": {
        "SUBMITTED": 2,
        "UNDER_REVIEW": 1,
        "APPROVED": 1,
        "ASSIGNED": 1,
        "IN_PROGRESS": 1,
        "RESOLVED": 4,
        "REJECTED": 1,
        "CANCELLED": 1
      },
      "byCategory": [
        { "categoryId": "uuid", "categoryName": "Electrical & Lighting", "isActive": true, "count": 5 }
      ],
      "byPriority": {
        "LOW": 2,
        "MEDIUM": 7,
        "HIGH": 3,
        "unassigned": 0
      },
      "byLocation": [
        {
          "campusId": "uuid",
          "campusName": "Engineering Faculty Campus",
          "campusCode": "ENG",
          "isActive": true,
          "count": 8,
          "buildings": [
            { "blockId": "uuid", "blockName": "Block B", "isActive": true, "count": 8 }
          ]
        }
      ],
      "activity": {
        "granularity": "day",
        "series": [
          {
            "bucketStart": "2026-12-18",
            "bucketEnd": "2026-12-18",
            "submittedCount": 3,
            "lifecycleEvents": {
              "SUBMITTED": 3,
              "UNDER_REVIEW": 1,
              "APPROVED": 0,
              "ASSIGNED": 0,
              "IN_PROGRESS": 0,
              "RESOLVED": 1,
              "REJECTED": 0,
              "CANCELLED": 0
            },
            "totalLifecycleEvents": 5
          }
        ]
      }
    }
  }
}
```

- `resolutionSummary` follows an explicit grouping: `resolved` = `RESOLVED`; `unresolved` = `SUBMITTED + UNDER_REVIEW + APPROVED + ASSIGNED + IN_PROGRESS`; `rejected` = `REJECTED`; `cancelled` = `CANCELLED`.
- `byCategory` includes active categories with `0` matching requests (and any inactive category with matching historical requests).
- `byLocation` preserves persisted campus/building relationships without inventing location names (`blockId: null` appears only if persisted campus-level requests without a building exist).
- Invalid date formats, reversed date ranges (`startDate > endDate`), unsupported enum values, unknown IDs, or mismatched `campusId`/`blockId` return `400`.

## Audit Logs (Implemented in P05)

### GET /api/v1/admin/audit-logs

ADMIN only (`401` unauthenticated, `403` non-admin). Supports optional filters `action`, `targetType`, `targetId`, `actorUserId`, `page`, `limit`. Returns `{ data: { auditLogs: AuditLogDto[] }, meta }`. Audit metadata automatically strips any secret/token/password keys before persistence.

## Campuses and Reference Data (Implemented in P06)

### GET /api/v1/campuses
Authenticated. Returns active campuses (`Engineering Faculty Campus` (`ENG`) and `Main Campus` (`MAIN`) initially). Optional query parameter `includeInactive=true` is honored for `ADMIN` only.
Returns `200 { data: { campuses: CampusDto[] } }`.

### GET /api/v1/campuses/:campusId
Authenticated. Returns `200 { data: { campus: CampusDto } }` (`404 CAMPUS_NOT_FOUND` if missing or inactive for non-admin).

### POST /api/v1/campuses (also `/api/v1/admin/campuses`)
ADMIN only (`403 FORBIDDEN` for non-admin). Body: `{ "name": string, "code": string, "isActive"?: boolean }`.
Returns `201 { data: { campus: CampusDto } }`, or `409 CAMPUS_ALREADY_EXISTS`. Records `CAMPUS_CREATED` audit log.

### PATCH /api/v1/campuses/:campusId (also `/api/v1/admin/campuses/:campusId`)
ADMIN only. Body: `{ "name"?: string, "code"?: string, "isActive"?: boolean }`.
Returns `200 { data: { campus: CampusDto } }`. Records `CAMPUS_UPDATED` audit log.

### GET /api/v1/campuses/:campusId/blocks
Authenticated. Returns active blocks belonging to `:campusId` (or all blocks when `includeInactive=true` for `ADMIN`).
Returns `200 { data: { blocks: BlockDto[] } }`.

### POST /api/v1/campuses/:campusId/blocks (also `POST /api/v1/blocks` and `/api/v1/admin/blocks`)
ADMIN only. Body: `{ "name": string, "isActive"?: boolean }`.
Returns `201 { data: { block: BlockDto } }`, or `409 BLOCK_ALREADY_EXISTS`. Records `BLOCK_CREATED` audit log.

### PATCH /api/v1/blocks/:blockId (also `PATCH /api/v1/campuses/:campusId/blocks/:blockId`)
ADMIN only. Body: `{ "name"?: string, "isActive"?: boolean }`. Validates parent campus consistency (`400 INVALID_LOCATION_HIERARCHY` if mismatched).
Returns `200 { data: { block: BlockDto } }`. Records `BLOCK_UPDATED` audit log.

### GET /api/v1/blocks/:blockId/floors
Authenticated. Returns active floors belonging to `:blockId` (or all floors when `includeInactive=true` for `ADMIN`).
Returns `200 { data: { floors: FloorDto[] } }`.

### POST /api/v1/blocks/:blockId/floors (also `POST /api/v1/floors` and `/api/v1/admin/floors`)
ADMIN only. Body: `{ "name": string, "isActive"?: boolean }`. Validates parent block/campus consistency.
Returns `201 { data: { floor: FloorDto } }`, or `409 FLOOR_ALREADY_EXISTS`. Records `FLOOR_CREATED` audit log.

### PATCH /api/v1/floors/:floorId (also `PATCH /api/v1/blocks/:blockId/floors/:floorId`)
ADMIN only. Body: `{ "name"?: string, "isActive"?: boolean }`. Validates parent block consistency (`400 INVALID_LOCATION_HIERARCHY` if mismatched).
Returns `200 { data: { floor: FloorDto } }`. Records `FLOOR_UPDATED` audit log.

### GET /api/v1/floors/:floorId/rooms
Authenticated. Returns active rooms belonging to `:floorId` (or all rooms when `includeInactive=true` for `ADMIN`).
Returns `200 { data: { rooms: RoomDto[] } }`.

### POST /api/v1/floors/:floorId/rooms (also `POST /api/v1/rooms` and `/api/v1/admin/rooms`)
ADMIN only. Body: `{ "name": string, "isActive"?: boolean }`. Validates parent floor/block/campus consistency.
Returns `201 { data: { room: RoomDto } }`, or `409 ROOM_ALREADY_EXISTS`. Records `ROOM_CREATED` audit log.

### PATCH /api/v1/rooms/:roomId (also `PATCH /api/v1/floors/:floorId/rooms/:roomId`)
ADMIN only. Body: `{ "name"?: string, "isActive"?: boolean }`. Validates parent floor consistency (`400 INVALID_LOCATION_HIERARCHY` if mismatched).
Returns `200 { data: { room: RoomDto } }`. Records `ROOM_UPDATED` audit log.

### GET /api/v1/categories
Authenticated. Returns active maintenance categories (or all categories when `includeInactive=true` for `ADMIN`).
Returns `200 { data: { categories: MaintenanceCategoryDto[] } }`.

### GET /api/v1/categories/:categoryId
Authenticated. Returns `200 { data: { category: MaintenanceCategoryDto } }`.

### POST /api/v1/categories (also `/api/v1/admin/categories`)
ADMIN only. Body: `{ "name": string, "description"?: string | null, "isActive"?: boolean }`.
Returns `201 { data: { category: MaintenanceCategoryDto } }`, or `409 CATEGORY_ALREADY_EXISTS`. Records `CATEGORY_CREATED` audit log.

### PATCH /api/v1/categories/:categoryId (also `/api/v1/admin/categories/:categoryId`)
ADMIN only. Body: `{ "name"?: string, "description"?: string | null, "isActive"?: boolean }`.
Returns `200 { data: { category: MaintenanceCategoryDto } }`. Records `CATEGORY_UPDATED` audit log.

### POST /api/v1/locations/validate
Authenticated. Validates a location hierarchy selection (`Campus → Block (optional) → Floor (optional) → Room (optional)` + `additionalLocationDetails` for corridors, toilets, outdoor areas, and shared spaces).
Rejects skipped parent levels, inactive records, or mismatched parent-child relationships with `400 INVALID_LOCATION_HIERARCHY`.
Returns `200 { data: { valid: true, location: ValidatedLocationHierarchyDto } }`.

## Maintenance Requests (Implemented in P05 & P07)

### POST /api/v1/requests
Authenticated `STUDENT` or `STAFF` only (`401` unauthenticated, `403` for `ADMIN` and `TECHNICIAN`). Supports optional `Idempotency-Key` header (or `idempotencyKey` body field) to prevent duplicate submissions on retries.
Body:
```json
{
  "title": "Broken classroom light",
  "description": "The ceiling light above the front whiteboard is flickering.",
  "categoryId": "uuid",
  "campusId": "uuid",
  "blockId": "uuid",
  "floorId": null,
  "roomId": null,
  "additionalLocationDetails": "Near the main corridor"
}
```
- `title` (5–120 chars after trim), `description` (20–2,000 chars after trim), `categoryId`, `campusId`, and `blockId` are required; `floorId`, `roomId`, and `additionalLocationDetails` are optional. Invalid inputs return `400 VALIDATION_ERROR` with `error.fields`.
- `requesterId` is strictly derived from the authenticated user (`req.userProfile.id`). Any `requesterId`, `requester`, `status`, `priority`, or `assignedTechnicianId` supplied in the request body is stripped/ignored.
- Validates active `categoryId` (`400 INVALID_CATEGORY`) and active location hierarchy (`Campus → Block → Floor (optional) → Room (optional)` via `validateLocationHierarchy`, `400 INVALID_LOCATION_HIERARCHY`).
- Atomically creates the `MaintenanceRequest` with a unique human-readable `requestNumber` (`CF-YYYY-NNNNNN`), `status: "SUBMITTED"`, `priority: "MEDIUM"`, and initial `RequestStatusHistory` (`previousStatus: null`, `newStatus: "SUBMITTED"`), and records a `REQUEST_CREATED` audit log.
- Returns `201 { data: { request: StudentMaintenanceRequestDto } }`.

### POST /api/v1/requests/:requestId/attachments
Authenticated request owner (`STUDENT` or `STAFF`) only (while status is `SUBMITTED` or `UNDER_REVIEW` and before any approval or technician assignment). Uploads 1–5 verified images (`JPG`, `JPEG`, `PNG`, `WEBP`, ≤ 5 MB each, max 5 attachments per request) via `{ files: [{ fileName, mimeType, contentBase64 }] }`. Validates magic bytes, decodes/re-encodes and strips EXIF metadata via `sharp` (`400 INVALID_ATTACHMENT_CONTENT`), size (`400 ATTACHMENT_TOO_LARGE`), and total count (`400 ATTACHMENT_LIMIT_EXCEEDED`), stores objects in the private Supabase Storage bucket (`SUPABASE_STORAGE_BUCKET`, default `request-attachments`, `public: false`), and performs atomic cleanup on storage failure. Returns `201 { data: { attachments: AttachmentDto[] } }`.

### PUT /api/v1/requests/:requestId/attachments/:attachmentId
Authenticated request owner (`STUDENT` or `STAFF`) only (while eligible before approval/assignment). Replaces an existing attachment with a newly validated/sanitized image in private Supabase Storage, preserving the existing file on validation or DB failure. Returns `200 { data: { attachment: AttachmentDto } }`.

### GET /api/v1/requests/:requestId/attachments/:attachmentId
Authenticated. Enforces request read access (`STUDENT`/`STAFF` owner, assigned `TECHNICIAN`, or `ADMIN`). Downloads the object from private Supabase Storage and streams it with `X-Content-Type-Options: nosniff` (never exposes public bucket URLs).

### DELETE /api/v1/requests/:requestId/attachments/:attachmentId
Authenticated owner (while eligible) or `ADMIN`. Deletes the attachment record and stored object from private Supabase Storage.

### GET /api/v1/requests
Authenticated. Supports query parameters:
- `status` (single or multiple values from `SUBMITTED` | `UNDER_REVIEW` | `APPROVED` | `ASSIGNED` | `IN_PROGRESS` | `RESOLVED` | `REJECTED` | `CANCELLED`; accepts single `?status=SUBMITTED`, comma-separated `?status=SUBMITTED,UNDER_REVIEW`, or repeated `?status=SUBMITTED&status=UNDER_REVIEW`)
- `priority` (`LOW` | `MEDIUM` | `HIGH`)
- `campusId`, `blockId`, `floorId`, `roomId`, `categoryId` (UUIDs)
- `requesterId`, `assignedTechnicianId` (UUIDs, honored for `ADMIN` only)
- `search` (case-insensitive substring search across `requestNumber`, `title`, `description`, and `additionalLocationDetails`, plus requester `displayName`/`email` for `ADMIN` only)
- `sortBy` (`createdAt` | `priority`, default `createdAt`)
- `sortOrder` (`desc` | `asc`, default `desc`; for `priority`, `desc` orders `HIGH -> MEDIUM -> LOW` with null priorities last and newest-first tie-breaking)
- `page` (default `1`), `limit` (default `25`, max `100`)

List results and DTOs depend on role:
- `STUDENT / STAFF`: own requests only (`StudentMaintenanceRequestDto[]`).
- `ADMIN`: all requests (`AdminMaintenanceRequestDto[]`, including `requester` identity).
- `TECHNICIAN`: assigned requests only (`TechnicianMaintenanceRequestDto[]`, omitting all reporter identity fields).

Returns `200 { data: { requests: RoleSpecificMaintenanceRequestDto[] }, meta: { page, limit, total, totalPages } }`.

### GET /api/v1/requests/:requestId
Authenticated. Enforces ownership (`STUDENT / STAFF`), assignment (`TECHNICIAN`), or full access (`ADMIN`). Returns `200 { data: { request: RoleSpecificMaintenanceRequestDto } }`, `403 FORBIDDEN`, or `404 REQUEST_NOT_FOUND`.

### POST /api/v1/requests/:requestId/cancel
Authenticated `STUDENT` or `STAFF` request owner only (`401 UNAUTHORIZED` if unauthenticated, `403 FORBIDDEN` for non-owners, `TECHNICIAN`, or `ADMIN`). Optional body: `{ "note"?: string | null, "confirmed"?: true }` (explicitly passing `"confirmed": false` is rejected with `400 VALIDATION_ERROR`).
- Eligible **only** from `SUBMITTED` or `UNDER_REVIEW` to `CANCELLED`, strictly before any Administrator approval or Maintenance Technician assignment has ever occurred.
- Permanently locked once Administrator approval or Maintenance Technician assignment has ever occurred (enforced atomically via row-level locking plus durable `RequestStatusHistory` and `AssignmentHistory` checks, even if status later changes or assignment is removed): rejected with `409 CANCELLATION_LOCKED`.
- Repeated cancellation attempts on an already `CANCELLED` request are rejected safely with `409 REQUEST_ALREADY_CANCELLED` without creating duplicate history or audit entries.
- Rejects cancellation of `IN_PROGRESS`, `RESOLVED`, or `REJECTED` requests with `400 INVALID_STATUS_TRANSITION`.
- Atomically updates only the request status to `CANCELLED` (preserving internal UUID, `requestNumber`, owner, original `createdAt`, and prior history), appends a `RequestStatusHistory` record (`previousStatus -> CANCELLED`), and records a `REQUEST_CANCELLED` audit log.
- Returns `200 { data: { request: StudentMaintenanceRequestDto, message: string } }`.

## Administrative Workflow (Implemented in P08)

All administrative workflow actions require `ADMIN` (`401 UNAUTHORIZED` if unauthenticated, `403 FORBIDDEN` for `STUDENT / STAFF` and `TECHNICIAN`). Any untrusted `status` field in the request body is stripped/ignored.

### POST /api/v1/requests/:requestId/review
Transitions a request from `SUBMITTED` to `UNDER_REVIEW` (`400 INVALID_STATUS_TRANSITION` from any other status).
Optional body: `{ "note"?: string | null }`.
Appends a `RequestStatusHistory` entry (`SUBMITTED -> UNDER_REVIEW`) and records a `REQUEST_REVIEWED` audit log.
Returns `200 { data: { request: AdminMaintenanceRequestDto } }`.

### POST /api/v1/requests/:requestId/approve
Transitions a request from `UNDER_REVIEW` to `APPROVED` (`400 INVALID_STATUS_TRANSITION` from any other status).
Optional body: `{ "note"?: string | null, "priority"?: "LOW" | "MEDIUM" | "HIGH" }`.
Appends a `RequestStatusHistory` entry (`UNDER_REVIEW -> APPROVED`) and records a `REQUEST_APPROVED` audit log.
Returns `200 { data: { request: AdminMaintenanceRequestDto } }`.

### POST /api/v1/requests/:requestId/reject
Transitions a request from `SUBMITTED` or `UNDER_REVIEW` to `REJECTED` (`400 INVALID_STATUS_TRANSITION` from any other status).
Optional body: `{ "note"?: string | null, "reason"?: string | null }`.
Appends a `RequestStatusHistory` entry (`previousStatus -> REJECTED`) and records a `REQUEST_REJECTED` audit log.
Returns `200 { data: { request: AdminMaintenanceRequestDto } }`.

### PATCH /api/v1/requests/:requestId/priority
Sets or updates request priority (`LOW` | `MEDIUM` | `HIGH`) on an active request (`SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `ASSIGNED`, `IN_PROGRESS`; rejects `RESOLVED`, `REJECTED`, `CANCELLED` with `400 INVALID_STATUS_TRANSITION`).
Body: `{ "priority": "LOW" | "MEDIUM" | "HIGH" }`.
Records a `REQUEST_PRIORITY_UPDATED` audit log.
Returns `200 { data: { request: AdminMaintenanceRequestDto } }`.

### POST /api/v1/requests/:requestId/assign
Assigns an active technician to an `APPROVED` request and transitions status from `APPROVED` to `ASSIGNED` (`400 INVALID_STATUS_TRANSITION` from any other status).
Body: `{ "technicianId": "uuid", "note"?: string | null }`.
- Validates that `technicianId` refers to an existing `ACTIVE` user with role `TECHNICIAN` (`400 INVALID_TECHNICIAN` otherwise).
- Atomically sets `assignedTechnicianId`, transitions status to `ASSIGNED`, appends an `AssignmentHistory` entry (`previousTechnicianId: null -> newTechnicianId`), appends a `RequestStatusHistory` entry (`APPROVED -> ASSIGNED`), and records a `REQUEST_ASSIGNED` audit log.
Returns `200 { data: { request: AdminMaintenanceRequestDto } }`.

### POST /api/v1/requests/:requestId/reassign
Reassigns a request currently in `ASSIGNED` or `IN_PROGRESS` status to a different active technician (`400 INVALID_STATUS_TRANSITION` from any other status).
Body: `{ "technicianId": "uuid", "note"?: string | null }`.
- Validates that `technicianId` refers to an existing `ACTIVE` user with role `TECHNICIAN` and is not already the currently assigned technician (`400 INVALID_TECHNICIAN`).
- Ensures at most one active technician assignment exists per request (`assignedTechnicianId` is replaced; the previous technician immediately loses access).
- Transitions status to `ASSIGNED`, appends an `AssignmentHistory` entry (`previousTechnicianId -> newTechnicianId`), appends a `RequestStatusHistory` entry (`previousStatus -> ASSIGNED`), and records a `REQUEST_REASSIGNED` audit log.
Returns `200 { data: { request: AdminMaintenanceRequestDto } }`.

### POST /api/v1/requests/:requestId/close
Disabled post-resolution transition (`ADMIN` only; `403 FORBIDDEN` for `TECHNICIAN` and `STUDENT / STAFF`). `RESOLVED` is the final successful state and read-only, so this endpoint rejects requests with `400 INVALID_STATUS_TRANSITION`.

## Technician Workflow (Implemented in P08)

Only the currently assigned `TECHNICIAN` (`request.assignedTechnicianId === currentUser.id`) may perform these actions (`403 FORBIDDEN` for `ADMIN`, `STUDENT / STAFF`, or unassigned technicians). Responses use `TechnicianMaintenanceRequestDto` and omit all reporter identity fields.

### POST /api/v1/requests/:requestId/start
Transitions an `ASSIGNED` request to `IN_PROGRESS` (`400 INVALID_STATUS_TRANSITION` from any other status).
Optional body: `{ "note"?: string | null }`.
Appends a `RequestStatusHistory` entry (`ASSIGNED -> IN_PROGRESS`) and records a `REQUEST_WORK_STARTED` audit log.
Returns `200 { data: { request: TechnicianMaintenanceRequestDto } }`.

### POST /api/v1/requests/:requestId/resolve
Records resolution notes and transitions an `IN_PROGRESS` request to `RESOLVED` (`400 INVALID_STATUS_TRANSITION` from any other status).
Body: `{ "resolutionNotes": string, "note"?: string | null }` (`resolutionNotes` is required, 1–2000 chars).
- Note: `RESOLVED` is the final successful state and becomes read-only (`closedAt` remains `null`).
- Atomically sets `status: "RESOLVED"`, `resolutionNotes`, and `resolvedAt`, appends a `RequestStatusHistory` entry (`IN_PROGRESS -> RESOLVED`), and records a `REQUEST_RESOLVED` audit log.
Returns `200 { data: { request: TechnicianMaintenanceRequestDto } }`.

## History (Implemented in P05, P07 & P08)

### GET /api/v1/requests/:requestId/status-history
Returns `200 { data: { statusHistory: Array<PrivacySafeStatusHistoryDto | AdminStatusHistoryDto> } }`.

### GET /api/v1/requests/:requestId/assignment-history
Returns `200 { data: { assignmentHistory: Array<TechnicianAssignmentHistoryDto | AdminAssignmentHistoryDto> } }`.

Responses are filtered according to role and reporter privacy rules (`TECHNICIAN` and `STUDENT / STAFF` status history omits `actorUserId` and `actor`).

## Request Creation Example

```json
{
  "title": "Broken classroom light",
  "description": "The ceiling light is not working.",
  "categoryId": "CATEGORY_ID",
  "campusId": "CAMPUS_ID",
  "blockId": null,
  "floorId": null,
  "roomId": null,
  "additionalLocationDetails": "Near the main corridor"
}
```

The requester ID is derived from the authenticated user.

## Priority Values

LOW
MEDIUM
HIGH

## Status Values

SUBMITTED
UNDER_REVIEW
APPROVED
ASSIGNED
IN_PROGRESS
RESOLVED
REJECTED
CANCELLED

## Important Privacy Rule

Technician responses must never contain reporter identity fields.

Do not include requester IDs, reporter emails, reporter names, or equivalent
identity information in technician DTOs.

## Implementation Note

This is the API contract for CampuFix.
Clearly distinguish planned endpoints from implemented endpoints:
- Implemented: `GET /api/health`, `GET /api/v1/health`, `GET /api/v1/health/db`, `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/forgot-password`, `GET /api/v1/auth/invitations/validate`, `POST /api/v1/auth/invitations/accept`, `POST /api/v1/admin/invitations`, `GET /api/v1/auth/me`, `GET /api/v1/users/me`, `PATCH /api/v1/users/me`, `GET /api/v1/users`, `GET /api/v1/users/:userId`, `PATCH /api/v1/users/:userId/status`, `GET /api/v1/admin/dashboard/overview`, `GET /api/v1/admin/reports`, `GET /api/v1/admin/audit-logs`, reference data endpoints (`GET/POST/PATCH /api/v1/campuses`, `GET/POST/PATCH /api/v1/campuses/:campusId/blocks`, `PATCH /api/v1/blocks/:blockId`, `GET/POST/PATCH /api/v1/blocks/:blockId/floors`, `PATCH /api/v1/floors/:floorId`, `GET/POST/PATCH /api/v1/floors/:floorId/rooms`, `PATCH /api/v1/rooms/:roomId`, `GET/POST/PATCH /api/v1/categories`, `POST /api/v1/locations/validate`), maintenance request endpoints (`POST /api/v1/requests`, `GET /api/v1/requests`, `GET /api/v1/requests/:requestId`, `POST /api/v1/requests/:requestId/cancel`, `GET /api/v1/requests/:requestId/status-history`, `GET /api/v1/requests/:requestId/assignment-history`), request workflow endpoints (`POST /api/v1/requests/:requestId/review`, `POST /api/v1/requests/:requestId/approve`, `POST /api/v1/requests/:requestId/reject`, `PATCH /api/v1/requests/:requestId/priority`, `POST /api/v1/requests/:requestId/assign`, `POST /api/v1/requests/:requestId/reassign`, `POST /api/v1/requests/:requestId/start`, `POST /api/v1/requests/:requestId/resolve`, `POST /api/v1/requests/:requestId/close`), full frontend API integration across all role-specific screens (P09), and end-to-end verification across all roles (P10).
- Planned: None (all MVP phases P01–P10 complete).

## Account Lifecycle (Implemented in P04)

### POST /api/v1/auth/forgot-password
Public. Body: `{ "email" }`. Always returns `200 { data: { message } }` (same response whether or not the account exists). Recovery email is sent by Supabase Auth; the link redirects to `${APP_BASE_URL}/reset-password`. Invalid email: `400 VALIDATION_ERROR`.

### POST /api/v1/admin/invitations
ADMIN only (`401` unauthenticated, `403` other roles). Body: `{ "email" }` (no role field; `400` if supplied). Always creates a TECHNICIAN invitation, expiring after `INVITATION_TTL_HOURS` (default 72). Returns `201 { data: { invitation: { id, email, role, status, expiresAt, createdAt }, emailDelivery: "SENT" | "FAILED" | "NOT_CONFIGURED", inviteUrl? } }`. `inviteUrl` is only returned outside production when the email could not be sent (manual sharing fallback). `409 EMAIL_ALREADY_EXISTS` if an account exists. Earlier pending invitations for the same email are revoked.

### GET /api/v1/auth/invitations/validate?token=...
Public. `200 { data: { email, role } }`, `400 INVALID_INVITATION` (unknown/used/revoked), `410 INVITATION_EXPIRED`.

### POST /api/v1/auth/invitations/accept
Public. Body: `{ token, password, displayName? }`. Invitee sets their own password. Creates a confirmed Supabase user and a TECHNICIAN profile, marks the invitation ACCEPTED (single use). `201 { data: { user } }`; errors as above plus `409 EMAIL_ALREADY_EXISTS`.
