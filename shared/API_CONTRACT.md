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

{
  "data": {},
  "meta": {}
}

The meta property may be omitted when unnecessary.

## Standard Error Response

{
  "error": {
    "code": "ERROR_CODE",
    "message": "Human-readable error message"
  }
}

Do not expose stack traces, database errors, tokens, or secrets.

## Authentication

Supabase Auth handles registration and login.

The frontend obtains a Supabase access token and sends it to Express.

Suggested backend endpoint:

GET /api/v1/auth/me

Returns the authenticated CampuFix profile.

## Users

GET /api/v1/users/me

Returns current user's profile.

Admin-only user management endpoints are implemented when required.

Technician invitations are admin-only.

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

This is the planned API contract.

During implementation, update it to match the actual implemented API.

Clearly distinguish planned endpoints from implemented endpoints.

Do not change the product requirements to match an accidental implementation.
