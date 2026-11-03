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

Prisma owns schema migrations and database seeding.

Database scripts available in `backend/package.json`:
- `npm run prisma:generate` — generates the Prisma client after schema modifications.
- `npm run prisma:deploy` — applies pending migrations to staging/production databases.
- `npm run prisma:migrate` — creates and applies new migrations in development.
- `npm run prisma:seed` — seeds initial reference data (campuses, locations, categories).
- `npx prisma studio` — launches a visual database browser on `http://localhost:5555`.

When changing the database:
1. Update Prisma schema (`backend/prisma/schema.prisma`).
2. Create a migration using `npm run prisma:migrate`.
3. Apply it to the development database.
4. Verify the resulting schema.
5. Run relevant tests (`npm test`).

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

## 9. Account Lifecycle and Email (P04)

Extra server variables: `SMTP_HOST`, `SMTP_PORT` (default 587), `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_FROM`, `APP_BASE_URL` (default http://localhost:5173), `INVITATION_TTL_HOURS` (default 72), `EMAIL_VERIFICATION_REQUIRED` (default false), `ADMIN_SEED_SECRET`, `ADMIN_SEED_EMAIL`, `ADMIN_SEED_PASSWORD`, `ADMIN_SEED_DISPLAY_NAME`.

### Seeding the first administrator
Run only on a trusted machine with backend/.env configured:

    ADMIN_SEED_SECRET   (>= 16 chars)
    ADMIN_SEED_EMAIL
    ADMIN_SEED_PASSWORD (>= 12 chars; never hardcoded)
    cd backend && npm run seed:admin -- --confirm <ADMIN_SEED_SECRET>

The command refuses to run without matching secrets, does nothing if any ADMIN already exists, refuses to promote an existing non-admin account, and prints no secrets. Remove ADMIN_SEED_PASSWORD from .env afterwards.

### Email limitations
See IMPLEMENTATION_STATUS.md (P04) for the current SMTP status and limits. Invitation emails go through the SMTP_* settings (any free SMTP provider, e.g. Brevo free tier or a Gmail app password). Verification and password-recovery emails are sent by Supabase Auth. Custom SMTP (Gmail) has been configured in the Supabase dashboard (Auth > SMTP), as reported by the project owner; Supabase's default SMTP is heavily rate limited and should not be relied on. Verified manually: the password-recovery email was received at a real address; a signup email was also received after registering with a real address. Enforced verification (EMAIL_VERIFICATION_REQUIRED=true) has not been tested yet.


### SMTP setup (Gmail example)
Set in backend/.env (never commit): SMTP_HOST=smtp.gmail.com, SMTP_PORT=465 (SSL), SMTP_USER=<gmail address>, SMTP_PASSWORD=<16-char Google app password; requires 2-Step Verification>, SMTP_FROM="CampuFix <gmail address>". The variable is named SMTP_PASSWORD (not SMTP_PASS). Gmail caps free accounts at roughly 500 emails/day. Tests send real mail only in the 1b. Real SMTP delivery test (to SMTP_USER); all other tests use a stub transport.

### Supabase redirect URLs (required for email links)
Supabase email links (signup confirmation, password reset) redirect to the project's **Site URL**, which defaults to http://localhost:3000 and shows an error page. In the Supabase dashboard under Authentication > URL Configuration set **Site URL** to the frontend URL (http://localhost:5173 in development) and add http://localhost:5173/** to **Redirect URLs**. The backend passes APP_BASE_URL as emailRedirectTo on signup and ${APP_BASE_URL}/reset-password for recovery; both must be allow-listed. Note: the frontend has no /reset-password page yet (P09), and links already sent before this change still point to the old Site URL.
