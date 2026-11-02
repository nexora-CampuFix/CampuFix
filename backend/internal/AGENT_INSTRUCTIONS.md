# AI Coding Agent Instructions

## Purpose

These instructions apply to AI coding agents working on CampuFix.

The agent must implement the project according to the documentation without
changing its agreed requirements or architecture.

## Documentation Priority

Use the following documents as the source of truth:

1. BLUEPRINT.md — product requirements and scope.
​2. DECISIONS.md — confirmed architectural and product decisions.
3. ARCHITECTURE.md — technical architecture.
4. DATABASE_SCHEMA.md — database design.
5. PLAN.md — implementation order.
6. The current phase document — exact implementation task.
7. shared/API_CONTRACT.md — frontend/backend contract.

If documents appear inconsistent, do not silently choose a new design.
Identify the conflict and ask for clarification.

## Implementation Rules

- Implement only the current phase.
- Do not skip phases.
- Do not implement future features early unless explicitly required.
- Do not redesign the application without approval.
- Do not replace the agreed technology stack.
- Do not introduce unnecessary dependencies.
- Keep the architecture modular and understandable.
- Prefer small, maintainable functions.
- Use TypeScript strict typing.
- Validate all external input.
- Use Zod for request validation.
- Handle errors consistently.
- Never expose secrets.
- Never trust frontend authorization.
- Never return raw database entities from API endpoints.

## Functional Testing Requirements

Testing is required throughout implementation.

For every feature:

1. Verify the expected successful behavior.
​2. Verify invalid input is rejected.
3. Verify unauthorized access is rejected.
4. Verify relevant role restrictions.
5. Verify database changes are correct.
6. Verify error handling.
7. Verify the frontend displays the correct result when applicable.

Do not consider a feature complete merely because:
- TypeScript compiles.
- The application builds.
- Unit tests pass.
- The endpoint returns HTTP 200.

Test the actual user-facing behavior.

## Security Requirements

- Public registration always creates STUDENT_STAFF.
- Public users cannot select ADMIN or TECHNICIAN.
- Only trusted backend processes can create privileged accounts.
- Verify Supabase JWTs using supported Supabase tooling.
- Obtain the application role from trusted database records.
- Enforce request ownership in the backend.
- Enforce technician assignment in the backend.
- Technicians must not receive reporter identity fields.
- Use role-specific response DTOs.
- Preserve audit and workflow history.
- Do not expose service-role keys to the browser.

## Phase Completion

A phase can be marked COMPLETE only when:

- Its implementation requirements are satisfied.
- Relevant automated tests pass.
- Manual functional tests pass.
- Relevant security tests pass.
- No known blocking issue remains.
- Documentation is updated.
- The project builds successfully.

At the end of each phase, report:

1. What was implemented.
​2. Files created or modified.
3. Automated tests performed and results.
4. Manual tests performed and results.
5. Security checks performed.
6. Known issues.
7. Whether the phase acceptance criteria are met.

Update IMPLEMENTATION_STATUS.md.

## Git

Use small, meaningful commits when appropriate.

Do not overwrite unrelated user changes.

Never commit:
- .env files
- API keys
- passwords
- database credentials
- Supabase service-role keys

## Current Phase

Always inspect IMPLEMENTATION_STATUS.md before starting work.

Work only on the next incomplete phase unless the user explicitly requests
debugging or changes to an earlier phase.
