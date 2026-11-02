# CampuFix — Frontend and Backend Integration Guide

## 1. Overview

The frontend and backend are separate applications.

Frontend:
React + TypeScript + Vite.

Backend:
Node.js + Express + TypeScript.

Authentication:
Supabase Auth.

Application data:
Express REST API backed by PostgreSQL.

## 2. Authentication Flow

1. User signs in through Supabase Auth.
​2. Supabase provides an access token.
3. Frontend obtains the current session.
4. Frontend sends the access token to Express.
5. Express verifies the token.
6. Express loads the trusted CampuFix profile and role.
7. Express authorizes the requested operation.

## 3. API Requests

Protected requests include:

Authorization: Bearer <access_token>

Example:

GET /api/v1/requests

The frontend should centralize API requests in one client module.

The API client should:
- Attach the current access token.
- Handle expired or invalid sessions.
- Parse standard API responses.
- Handle errors consistently.
- Avoid logging tokens.

## 4. Role Information

The frontend may use the authenticated profile to display role-specific
navigation and screens.

However, frontend role information is never an authorization mechanism.

The backend must independently enforce permissions.

## 5. DTOs

The backend returns explicit response DTOs.

Student/staff DTOs:
- Only their own request information.

Admin DTOs:
- Administrative request information, including reporter identity.

Technician DTOs:
- Assigned request information.
- No reporter identity fields.

The frontend must not expect reporter identity in technician responses.

## 6. Mock Data

Mock data is permitted during early UI development.

Mock mode must be:
- Clearly separated from real API mode.
- Used only for development/testing.
- Never treated as real authentication.
- Never treated as real authorization.

## 7. Error Handling

Handle:
- 400 validation errors.
- 401 unauthenticated requests.
- 403 forbidden actions.
- 404 missing resources.
- 409 workflow conflicts.
- 500 unexpected server errors.

Show useful messages without exposing internal server details.

## 8. Integration Testing

Verify:
- Token attachment.
- Session restoration.
- Role-specific UI.
- Request creation.
- Request listing.
- Workflow actions.
- Error handling.
- Privacy behavior.

Test with real accounts for all three roles.
