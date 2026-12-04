# P10 — End-to-End Verification and Local Demo

## Goal

Verify the entire CampuFix MVP through real user workflows.

P10 is final end-to-end verification, not the first testing phase.

## Test Accounts

Prepare separate test accounts for:
- Student/staff.
- Administrator.
- Technician A.
- Technician B.

Use test accounts and non-production data.

## Main End-to-End Scenario

1. Student/staff registers.
​2. Student/staff logs in.
3. Student/staff submits a maintenance request.
4. Admin logs in.
5. Admin reviews the request.
6. Admin approves it.
7. Admin assigns Technician A.
8. Technician A logs in.
9. Technician A views the assigned request.
10. Technician A starts work.
11. Technician A adds resolution notes.
12. Technician A marks the request Resolved.
13. Admin logs in again.
14. Admin verifies the resolution.
15. Admin closes the request.
16. Student/staff checks the final status.

## Additional Scenarios

- Request rejection.
- Request cancellation before work begins.
- Technician reassignment.
- Invalid status transition.
- Suspended account.
- Invalid token.
- Unauthorized API access.
- Cross-user request access.
- Technician access to unassigned request.
- Technician response privacy inspection.

## Security Verification

Inspect real API responses.

Confirm technician responses do not contain reporter identity.

Test endpoints directly, not only through the frontend.

Confirm privileged roles cannot be created through public registration.

## Quality Checks

- Typecheck.
- Lint.
- Unit tests.
- Integration tests.
- Build.
- Manual browser tests.
- End-to-end tests.

## Local Demo Documentation

Document:
- Prerequisites.
- Environment variables.
- Database setup.
- Migration commands.
- Seed commands.
- Backend start command.
- Frontend start command.
- Test accounts setup.
- Troubleshooting.

## Acceptance Criteria

The full maintenance lifecycle works.

All role restrictions work.

Reporter privacy is enforced.

History is preserved.

No known critical bugs remain.

The application can be demonstrated locally.
