# CampuFix — Development Guide

## 1. Prerequisites

Install:
- Node.js LTS compatible with the selected project dependencies.
- npm.
- Git.
- A code editor.
- A Supabase account.

Use the Node.js version specified by the project's package configuration.

## 2. Environment Configuration

Keep separate environment files for client and server where appropriate.

Example server variables:

DATABASE_URL=
DIRECT_URL=
SUPABASE_URL=
SUPABASE_ANON_KEY=
SUPABASE_JWT_ISSUER=
SUPABASE_JWKS_URL=
SMTP_HOST=
SMTP_PORT=
SMTP_USER=
SMTP_PASSWORD=
ADMIN_SEED_SECRET=

Only define variables that the implemented configuration actually uses.

Example client variables:

VITE_SUPABASE_URL=
VITE_SUPABASE_ANON_KEY=
VITE_API_BASE_URL=

Never place server secrets in VITE_ variables.

Never commit environment files.

## 3. Local Development

The exact npm scripts are established in P01.

Expected development processes:

- Start Express backend.
- Start Vite frontend.
- Open the frontend in a browser.
- Verify backend health endpoint.

## 4. Database Workflow

Prisma owns schema migrations.

When changing the database:
1. Update Prisma schema.
​2. Create a migration.
3. Apply it to the development database.
4. Verify the resulting schema.
5. Run relevant tests.

Never manually modify production data to bypass migrations.

## 5. Testing

Run the project's configured:
- Typecheck.
- Lint.
- Unit tests.
- Integration tests.
- Build.

Also perform manual functional tests in the browser.

## 6. Security

- Keep credentials out of source control.
- Use least-privilege access.
- Validate request bodies and parameters.
- Verify JWTs.
- Enforce roles and ownership in the backend.
- Never trust client-provided role values.
- Never expose reporter identity to technicians.

## 7. Phase Checkpoints

After each phase:
- Run tests.
- Manually test the feature.
- Review authorization.
- Update IMPLEMENTATION_STATUS.md.
- Record known issues.
- Commit verified work when appropriate.

## 8. Deployment

The MVP is initially developed and demonstrated locally.

Deployment configuration should be added only when requested.

Do not assume local development settings are production-safe.
