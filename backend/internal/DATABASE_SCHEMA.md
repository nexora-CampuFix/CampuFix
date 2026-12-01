# CampuFix — Database Schema Design

This document describes the logical schema and its physical Prisma implementation (finalized in P02).

## Implementation Summary (P02)

The physical database schema is managed via Prisma ORM (`backend/prisma/schema.prisma`) targeting Supabase PostgreSQL.
- Primary keys use UUID strings (`@default(uuid())`).
- PostgreSQL tables use snake_case naming (`@@map`), while TypeScript models use camelCase.
- Initial reproducible migration: `backend/prisma/migrations/20261102000000_init/migration.sql`.
- Enums: `UserRole`, `AccountStatus`, `RequestStatus`, `RequestPriority`.

## 1. UserProfile

Application profile linked to Supabase Auth.

Fields:
- id
- auth_user_id
- email
- display_name
- role
- account_status
- created_at
- updated_at

Roles:
- STUDENT
- STAFF
- ADMIN
- TECHNICIAN

Account status should support active and suspended accounts.

The role must be controlled by trusted backend operations.

## 2. Campus

Fields:
- id
- name
- code
- is_active
- created_at
- updated_at

Initial records:
- Engineering Faculty Campus
- Main Campus

## 3. Block

Fields:
- id
- campus_id
- name
- is_active

A campus may contain multiple blocks.

## 4. Floor

Fields:
- id
- block_id
- name
- is_active

A block may contain multiple floors.

## 5. Room

Fields:
- id
- floor_id
- name
- is_active

A floor may contain multiple rooms.

Room is optional for maintenance requests.

## 6. MaintenanceCategory

Fields:
- id
- name
- description
- is_active
- created_at
- updated_at

Administrators manage categories.

## 7. MaintenanceRequest

Fields:
- id
- request_number (unique human-readable identifier, e.g. CF-2026-000001)
- idempotency_key (nullable, unique per requester_id)
- title
- description
- category_id
- campus_id
- block_id (nullable in DB; required on new submissions)
- floor_id (nullable)
- room_id (nullable)
- additional_location_details (nullable)
- requester_id
- assigned_technician_id (nullable)
- status
- priority (defaults to MEDIUM)
- resolution_notes (nullable)
- created_at
- updated_at
- resolved_at (nullable)
- closed_at (nullable)

Requester relationship must be retained for accountability.

## 7b. RequestAttachment

Fields:
- id
- request_id
- uploader_id
- original_name
- mime_type
- size_bytes
- storage_key (unique)
- created_at

## 8. RequestStatusHistory

Fields:
- id
- request_id
- actor_user_id
- previous_status (nullable for initial status)
- new_status
- note (optional)
- created_at

Records every status transition.

## 9. AssignmentHistory

Fields:
- id
- request_id
- actor_user_id
- previous_technician_id (nullable)
- new_technician_id
- created_at

Records assignment and reassignment.

## 10. AuditLog

Use for important administrative and security-sensitive actions.

Suggested fields:
- id
- actor_user_id (nullable for system actions)
- action
- target_type
- target_id
- metadata (structured JSON, excluding secrets)
- created_at

Do not store passwords, access tokens, or secrets in audit metadata.

## 11. Relationships

- UserProfile has many submitted MaintenanceRequests.
- UserProfile may be assigned many MaintenanceRequests as technician.
- Campus has many Blocks.
- Block has many Floors.
- Floor has many Rooms.
- MaintenanceCategory has many MaintenanceRequests.
- MaintenanceRequest has many RequestStatusHistory entries.
- MaintenanceRequest has many AssignmentHistory entries.

## 12. Important Constraints

- Email must be unique.
- Supabase Auth user reference must be unique.
- Public registration cannot create privileged roles.
- A request must have a valid campus.
- Optional location records must belong to the selected campus hierarchy.
- Only a technician can be assigned as a technician.
- A request has at most one current assigned technician.
- Status transitions must be validated by backend logic.
- History records must be preserved.
- Do not delete historical records when suspending users.

## 13. Privacy

Technician query results must not include requester identity fields.

Use explicit select clauses and role-specific DTO mapping.

Do not serialize raw Prisma models.

## 14. Invitation (P04)

Table `invitations`: id, email, role (always TECHNICIAN), token_hash (SHA-256 of the raw token, unique; the raw token is never stored), status (PENDING | ACCEPTED | REVOKED), expires_at, invited_by_id (nullable FK to user_profiles, ON DELETE SET NULL), accepted_at, created_at. Index on email. Migration: `20261103000000_invitations`.
