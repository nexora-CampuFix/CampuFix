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

Public registration for students and staff. Always creates a `STUDENT_STAFF` profile. Attempting to pass a privileged role (`ADMIN` or `TECHNICIAN`) returns `403 FORBIDDEN_ROLE_SELECTION`.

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
      "role": "STUDENT_STAFF",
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
      "role": "STUDENT_STAFF",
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
      "role": "STUDENT_STAFF",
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

## Audit Logs (Implemented in P05)

### GET /api/v1/admin/audit-logs

ADMIN only (`401` unauthenticated, `403` non-admin). Supports optional filters `action`, `targetType`, `targetId`, `actorUserId`, `page`, `limit`. Returns `{ data: { auditLogs: AuditLogDto[] }, meta }`. Audit metadata automatically strips any secret/token/password keys before persistence.

## Campuses and Reference Data

GET /api/v1/campuses

GET /api/v1/campuses/:campusId/blocks

GET /api/v1/blocks/:blockId/floors

GET /api/v1/floors/:floorId/rooms

GET /api/v1/categories

Reference data management endpoints are admin-only.

## Maintenance Requests

POST /api/v1/requests

GET /api/v1/requests

GET /api/v1/requests/:requestId

POST /api/v1/requests/:requestId/cancel

List results depend on role:
- STUDENT_STAFF: own requests.
- ADMIN: all requests.
- TECHNICIAN: assigned requests only.

## Administrative Workflow

POST /api/v1/requests/:requestId/review

POST /api/v1/requests/:requestId/approve

POST /api/v1/requests/:requestId/reject

PATCH /api/v1/requests/:requestId/priority

POST /api/v1/requests/:requestId/assign

POST /api/v1/requests/:requestId/reassign

POST /api/v1/requests/:requestId/close

All administrative actions require ADMIN.

## Technician Workflow

POST /api/v1/requests/:requestId/start

POST /api/v1/requests/:requestId/resolve

Only the currently assigned technician may perform these actions.

## History

GET /api/v1/requests/:requestId/status-history

GET /api/v1/requests/:requestId/assignment-history

Responses must be filtered according to role and privacy rules.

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
URGENT

## Status Values

SUBMITTED
UNDER_REVIEW
APPROVED
ASSIGNED
IN_PROGRESS
RESOLVED
CLOSED
REJECTED
CANCELLED

## Important Privacy Rule

Technician responses must never contain reporter identity fields.

Do not include requester IDs, reporter emails, reporter names, or equivalent
identity information in technician DTOs.

## Implementation Note

This is the API contract for CampuFix.
Clearly distinguish planned endpoints from implemented endpoints:
- Implemented: `GET /api/health`, `GET /api/v1/health`, `GET /api/v1/health/db`, `POST /api/v1/auth/register`, `POST /api/v1/auth/login`, `POST /api/v1/auth/forgot-password`, `GET /api/v1/auth/invitations/validate`, `POST /api/v1/auth/invitations/accept`, `POST /api/v1/admin/invitations`, `GET /api/v1/auth/me`, `GET /api/v1/users/me`, `PATCH /api/v1/users/me`, `GET /api/v1/users`, `GET /api/v1/users/:userId`, `PATCH /api/v1/users/:userId/status`, `GET /api/v1/admin/audit-logs`, and role/ownership/assignment-authorized read endpoints `GET /api/v1/requests`, `GET /api/v1/requests/:requestId`, `GET /api/v1/requests/:requestId/status-history`, `GET /api/v1/requests/:requestId/assignment-history`.
- Planned: Reference data endpoints (P06), request creation & cancellation (P07), and workflow transition endpoints (P08).

## Account Lifecycle (Implemented in P04)

### POST /api/v1/auth/forgot-password
Public. Body: `{ "email" }`. Always returns `200 { data: { message } }` (same response whether or not the account exists). Recovery email is sent by Supabase Auth; the link redirects to `${APP_BASE_URL}/reset-password`. Invalid email: `400 VALIDATION_ERROR`.

### POST /api/v1/admin/invitations
ADMIN only (`401` unauthenticated, `403` other roles). Body: `{ "email" }` (no role field; `400` if supplied). Always creates a TECHNICIAN invitation, expiring after `INVITATION_TTL_HOURS` (default 72). Returns `201 { data: { invitation: { id, email, role, status, expiresAt, createdAt }, emailDelivery: "SENT" | "FAILED" | "NOT_CONFIGURED", inviteUrl? } }`. `inviteUrl` is only returned outside production when the email could not be sent (manual sharing fallback). `409 EMAIL_ALREADY_EXISTS` if an account exists. Earlier pending invitations for the same email are revoked.

### GET /api/v1/auth/invitations/validate?token=...
Public. `200 { data: { email, role } }`, `400 INVALID_INVITATION` (unknown/used/revoked), `410 INVITATION_EXPIRED`.

### POST /api/v1/auth/invitations/accept
Public. Body: `{ token, password, displayName? }`. Invitee sets their own password. Creates a confirmed Supabase user and a TECHNICIAN profile, marks the invitation ACCEPTED (single use). `201 { data: { user } }`; errors as above plus `409 EMAIL_ALREADY_EXISTS`.
