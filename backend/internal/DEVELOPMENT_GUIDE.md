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
Supabase email links (signup confirmation, password reset) redirect to the project's **Site URL**, which defaults to http://localhost:3000 and shows an error page. In the Supabase dashboard under Authentication > URL Configuration set **Site URL** to the frontend URL (http://localhost:5173 in development) and add http://localhost:5173/** to **Redirect URLs**. The backend passes `${APP_BASE_URL}/verify-email` as emailRedirectTo on signup and `${APP_BASE_URL}/reset-password` for recovery; both must be allow-listed.

---

## 10. Local Demo Guide (P10)

This section provides step-by-step instructions to set up, run, and demonstrate the complete CampuFix MVP locally across all three roles (`STUDENT / STAFF`, `ADMIN`, `TECHNICIAN`).

### 10.1 Prerequisites

- **Node.js**: v20+ LTS recommended
- **npm**: v9+
- **Git**
- **Supabase Project**: Active Supabase project with PostgreSQL database and Supabase Auth enabled
- **Modern Web Browser**: Chrome, Edge, or Firefox (use separate browser profiles or incognito windows to stay signed into multiple roles simultaneously, or log out/in between steps)

### 10.2 Environment Variables

Create `backend/.env` (from `backend/.env.example`) and `frontend/.env` (from `frontend/.env.example`). Never commit `.env` files or place server secrets in `VITE_*` variables.

#### Backend (`backend/.env`):
```env
PORT=5000
NODE_ENV=development
CORS_ORIGIN=http://localhost:5173

# Supabase PostgreSQL connections
# Transaction pooler (port 6543) for runtime Prisma queries:
DATABASE_URL=postgresql://postgres.[project-ref]:[password]@aws-0-[region].pooler.supabase.com:6543/postgres?pgbouncer=true
# Direct session connection (port 5432) for Prisma migrations:
DIRECT_URL=postgresql://postgres.[project-ref]:[password]@aws-0-[region].pooler.supabase.com:5432/postgres

# Supabase Auth
SUPABASE_URL=https://[project-ref].supabase.co
SUPABASE_ANON_KEY=your_supabase_anon_key
SUPABASE_SERVICE_ROLE_KEY=your_supabase_service_role_key

# Account lifecycle & invitation settings
APP_BASE_URL=http://localhost:5173
INVITATION_TTL_HOURS=72
EMAIL_VERIFICATION_REQUIRED=false

# Optional free SMTP provider for technician invitation emails
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=your_email@gmail.com
SMTP_PASSWORD=your_16_char_app_password
SMTP_FROM="CampuFix <your_email@gmail.com>"

# Controlled initial administrator seed (remove ADMIN_SEED_PASSWORD after seeding)
ADMIN_SEED_SECRET=your_random_secret_at_least_16_chars
ADMIN_SEED_EMAIL=admin@example.com
ADMIN_SEED_PASSWORD=YourStrongAdminPassword!2026
ADMIN_SEED_DISPLAY_NAME="Campus Facilities Admin"
```

#### Frontend (`frontend/.env`):
```env
VITE_API_BASE_URL=http://localhost:5000
VITE_SUPABASE_URL=https://[project-ref].supabase.co
VITE_SUPABASE_ANON_KEY=your_supabase_anon_key
```

### 10.3 Database Setup, Migration Commands & Seed Commands

Install dependencies and prepare the database from the repository root:

```bash
# 1. Install dependencies
npm --prefix backend install
npm --prefix frontend install

# 2. Generate Prisma client
npm --prefix backend run prisma:generate

# 3. Apply database migrations (use prisma:deploy for existing migrations, or prisma:migrate when creating new ones)
npm --prefix backend run prisma:deploy

# 4. Seed initial reference data (Engineering Faculty Campus, Main Campus, and maintenance categories)
npm --prefix backend run prisma:seed

# 5. Seed the initial Administrator account (one-time controlled command)
npm --prefix backend run seed:admin -- --confirm <YOUR_ADMIN_SEED_SECRET>
```

### 10.4 Backend and Frontend Start Commands

Start both servers in separate terminals from the repository root:

**Terminal 1 — Backend API (`http://localhost:5000`):**
```bash
npm --prefix backend run dev
```
*(For production build execution: `npm --prefix backend run build && npm --prefix backend start`)*

**Terminal 2 — Frontend Client (`http://localhost:5173`):**
```bash
npm --prefix frontend run dev
```
*(For production preview: `npm --prefix frontend run build && npm --prefix frontend run preview`)*

Verify health at `http://localhost:5173` (Status page) or directly via `GET http://localhost:5000/api/v1/health` and `GET http://localhost:5000/api/v1/health/db`.

### 10.5 Test Accounts Setup

Prepare four distinct non-production accounts for the end-to-end demonstration:

1. **Administrator (`ADMIN`)**:
   - Created via `npm --prefix backend run seed:admin -- --confirm <ADMIN_SEED_SECRET>` using `ADMIN_SEED_EMAIL` and `ADMIN_SEED_PASSWORD`.
   - Log in at `http://localhost:5173/login`.
   - Optional: Open **Reference Data** (`/reference-data`) to add campus blocks, floors, and rooms under `Engineering Faculty Campus` (`ENG`) or `Main Campus` (`MAIN`).
2. **Technician A & Technician B (`TECHNICIAN`)**:
   - While logged in as **Administrator**, open **Users & Technicians** (`/admin/users`).
   - Enter Technician A's email in the **Invite Technician** form and submit.
   - Open the invitation link (delivered via email if SMTP is configured, or displayed directly as a fallback `inviteUrl` in development when SMTP delivery is unconfigured/offline) at `/accept-invitation?token=...`.
   - Set Technician A's display name and password to activate the `TECHNICIAN` account.
   - Repeat for Technician B.
3. **Student/Staff (`STUDENT / STAFF`)**:
   - Open `http://localhost:5173/register` and self-register with a test email, display name, and password.
   - Public registration strictly creates an `ACTIVE` `STUDENT / STAFF` account.

### 10.6 End-to-End Demo Walkthrough (Main 16-Step Lifecycle)

1. **Register & Log in as Student/Staff**: Register at `/register` (or log in at `/login`) and navigate to **Requests** (`/requests`).
2. **Submit Request**: Fill in the **Submit Maintenance Request** form (Title, Category, Campus, optional Block/Floor/Room or common area details, Description) and submit. The request is created with status `SUBMITTED`.
3. **Log in as Admin**: Sign in at `/login` with the administrator account and open **Requests** (`/requests`).
4. **Review Request**: Select the newly submitted request. Confirm that the reporter's name and email are visible to the administrator. In the **Admin Workflow Controls** panel, click **Move to Under Review** (`SUBMITTED → UNDER_REVIEW`).
5. **Approve & Prioritize**: Set priority (`LOW`, `MEDIUM`, `HIGH`, or `URGENT`) and click **Approve Request** (`UNDER_REVIEW → APPROVED`).
6. **Assign Technician A**: Select **Technician A** from the active technician dropdown and click **Assign Technician** (`APPROVED → ASSIGNED`).
7. **Log in as Technician A**: Sign in at `/login` as Technician A and open **Requests** (`/requests`).
8. **Inspect Assigned Request & Verify Privacy**: Select the assigned request. Verify that location, category, priority, and problem description are visible, while **zero reporter identity** (no requester name, email, or user ID) is present in the UI or network payload.
9. **Start Work**: In the **Technician Workflow** panel, click **Start Work** (`ASSIGNED → IN_PROGRESS`).
10. **Resolve Request**: Enter detailed **Resolution Notes** and click **Mark as Resolved** (`IN_PROGRESS → RESOLVED`). Confirm the request is `RESOLVED` and not yet `CLOSED`.
11. **Log in as Admin & Close Request**: Sign back in as Administrator, inspect the technician's resolution notes and timestamps, and click **Verify & Close Request** (`RESOLVED → CLOSED`).
12. **Verify as Student/Staff**: Sign in as the Student/Staff requester, open the request, and confirm the final status (`CLOSED`), resolution notes, and complete chronological **Status History**.

### 10.7 Troubleshooting

- **Database Connection Error (`Can't reach database server`)**:
  - Verify `DATABASE_URL` (port `6543` with `?pgbouncer=true`) and `DIRECT_URL` (port `5432`) in `backend/.env`.
  - Ensure your network/firewall permits outbound TCP connections to `*.pooler.supabase.com` on ports `5432` and `6543`.
- **CORS Errors in Browser**:
  - Confirm `CORS_ORIGIN` in `backend/.env` matches the Vite dev server origin (`http://localhost:5173`) and `VITE_API_BASE_URL` in `frontend/.env` points to `http://localhost:5000`.
- **Technician Invitation Email Not Received**:
  - In development (`NODE_ENV=development`), if SMTP is not configured or cannot connect, `POST /api/v1/admin/invitations` returns `inviteUrl` in the response and displays the clickable `/accept-invitation?token=...` link directly in the Admin Users UI so you can complete invitation acceptance locally without an external mail server.
- **`401 UNAUTHORIZED` on API Calls**:
  - Confirm `SUPABASE_URL` and `SUPABASE_ANON_KEY` in `backend/.env` match `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in `frontend/.env`. Log out and log back in to refresh an expired JWT.
- **Port Already in Use (`EADDRINUSE`)**:
  - Change `PORT` in `backend/.env` (and update `VITE_API_BASE_URL` in `frontend/.env`), or stop the existing process occupying port `5000` or `5173`.

