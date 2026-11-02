# P01 — Project Foundation

## Goal

Create the initial CampuFix repository structure and working frontend/backend
development environments.

## Tasks

### Backend
- Initialize Node.js and TypeScript.
- Set up Express.
- Add a health endpoint.
- Add centralized error handling.
- Add environment configuration.
- Add basic request logging without sensitive information.
- Add Zod.
- Configure Vitest and Supertest.

### Frontend
- Initialize React, TypeScript, and Vite.
- Configure Tailwind CSS.
- Configure React Router.
- Create a basic application layout.
- Create a basic health/status page.
- Add a small API client module.
- Display backend connection status.

### Repository
- Configure scripts.
- Add .gitignore.
- Add environment example files.
- Add README instructions.
- Keep client and server independently runnable.

## Testing

- Start backend.
- Call health endpoint.
- Start frontend.
- Verify frontend loads.
- Verify frontend can call backend.
- Verify backend error handling.
- Run typecheck, tests, and builds.

## Acceptance Criteria

- Frontend starts.
- Backend starts.
- Health endpoint returns expected response.
- Frontend can display backend health.
- No secrets are committed.
- Automated checks pass.
