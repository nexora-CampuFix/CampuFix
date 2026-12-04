# CampuFix — Implementation Roadmap

## Development Strategy

Implement the backend and frontend progressively.

The frontend begins in P01 as a basic testing interface. It is not postponed
until the backend is completely finished.

Use small, independently verifiable phases.

Do not implement all features in one large task.

## P01 — Project Foundation

Set up the repository, TypeScript, Vite React client, Express server,
scripts, environment configuration, and basic health endpoint.

Acceptance:
- Client starts.
- Server starts.
- Health endpoint works.
- Typecheck and build succeed.
- Basic frontend can display backend health.

## P02 — Supabase and Database

Configure Supabase PostgreSQL and Prisma.

Create the initial schema and migration workflow.

Acceptance:
- Backend connects to PostgreSQL.
- Prisma migrations work.
- Database queries work.
- No credentials are exposed to the frontend.

## P03 — Authentication Foundation

Integrate Supabase Auth.

Implement registration, login, logout, session restoration, and backend
JWT verification.

Acceptance:
- Student/staff can register and log in.
- Authenticated API requests work.
- Invalid tokens are rejected.
- Public signup cannot choose a privileged role.

## P04 — Email and Account Lifecycle

Configure an approved free SMTP option if feasible.

Implement supported verification, recovery, and technician invitation flows.

Create the first administrator through a secure seed command.

Acceptance:
- Account lifecycle works with the approved email setup.
- No paid dependency is introduced without approval.
- Admin seed is secure and repeatable only under controlled conditions.

## P05 — Authorization and Security

Implement role-based permissions, request ownership foundations, user
management restrictions, audit records, and role-specific DTO rules.

Acceptance:
- Each role has correct permissions.
- Unauthorized requests are rejected.
- Technician responses do not contain reporter identity.

## P06 — Reference Data

Implement campuses, blocks, floors, rooms, common locations, and categories.

Seed the two initial campuses.

Acceptance:
- Exactly the two agreed campuses exist initially.
- Location hierarchy supports optional levels and common areas.
- Admin can manage reference data.

## P07 — Maintenance Requests

Implement request submission, retrieval, filtering, and eligible cancellation.

Acceptance:
- Student/staff can create requests.
- Users only see their own requests.
- Admin can see all requests.
- Technician access is limited to assigned requests.
- Input validation works.

## P08 — Request Workflow

Implement review, approval, rejection, priority, assignment, reassignment,
progress, resolution, and closure.

Acceptance:
- Backend enforces all valid transitions.
- Invalid transitions are rejected.
- Exactly one active technician assignment exists per request.
- Status and assignment history are preserved.
- Admin closes resolved work.

## P09 — Frontend API Integration

Connect the frontend screens to real authentication and API endpoints.

Remove temporary mocks from the real application flow.

Acceptance:
- Role-appropriate screens work.
- Forms submit real data.
- Loading and error states work.
- Ownership and role restrictions are reflected correctly.
- Backend remains the authority for permissions.

## P10 — End-to-End Verification and Local Demo

Test the complete workflow using separate accounts for each role.

Acceptance:
- Complete lifecycle works.
- Security and privacy tests pass.
- Build and automated tests pass.
- Manual functional tests pass.
- Local demo instructions are documented.

## Testing Throughout All Phases

Do not wait until P10 to test features.

Every phase must include:
- Automated tests.
- Manual functional checks.
- Relevant negative tests.
- Security tests where applicable.

P10 is final end-to-end verification, not the first time the application
is tested.
