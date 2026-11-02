# P05 — Authorization and Security

## Goal

Establish backend authorization and privacy rules before implementing
the main maintenance workflow.

## Tasks

- Implement role-based authorization middleware.
- Implement account suspension checks.
- Implement trusted profile/role lookup.
- Establish role-specific DTO patterns.
- Add audit logging for important actions.
- Establish ownership-checking helpers.
- Establish technician-assignment authorization.
- Add rate limiting where appropriate.

## Permissions

STUDENT_STAFF:
- Own account.
- Own requests only.

ADMIN:
- Administrative access to requests and users.
- Reference data management.
- Reporter identity access.

TECHNICIAN:
- Assigned requests only.
- No reporter identity.

## Privacy Requirements

Technician responses must not contain:
- Reporter name.
- Reporter email.
- Requester user ID.
- Reporter account ID.
- Equivalent identity information.

Do not rely on frontend hiding.

Use explicit database selections and role-specific DTOs.

## Testing

Test every role against protected routes.

Test suspended accounts.

Test cross-user request access.

Test technician access to unassigned requests.

Inspect actual technician API response JSON for identity leakage.

Check list, detail, nested relations, search, and error responses.

## Acceptance Criteria

- Backend enforces all role permissions.
- Ownership checks work.
- Technician assignment restrictions work.
- Reporter identity is excluded from technician responses.
- Audit records are preserved.
