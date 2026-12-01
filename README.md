# CampuFix

**Campus Maintenance Management System**

CampuFix is a university campus maintenance management system designed to organize maintenance requests, improve communication between students/staff and maintenance personnel, and simplify maintenance operations across university campuses.

---

## Architecture & Technology Stack

- **Architecture Style**: Modular monolith with decoupled frontend and backend.
- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, Supabase JS Client.
- **Backend**: Node.js, Express, TypeScript, Prisma ORM (v6), Zod request validation, Vitest, Supertest, Nodemailer.
- **Database & Identity**: Supabase (PostgreSQL with connection pooler and direct migration URL, Supabase Auth).
- **Security & Authorization**: Express backend acts as the sole authority for roles and permissions. Role data is loaded from trusted database records (never user-editable JWT metadata).

---

## User Roles & Core Permissions

| Role | Scope & Permissions | Privacy Protections |
|---|---|---|
| **STUDENT** / **STAFF** | Public self-registration (`STUDENT` default, or `STAFF`). Can submit requests, track own request statuses, and cancel eligible requests. | Can only view and interact with their own submitted requests. |
| **TECHNICIAN** | Created exclusively via administrator email invitation. Can view and work on assigned requests. | **Strict reporter privacy**: Technicians never receive reporter identity fields (no reporter ID, email, name, or account ID) in lists, details, history, searches, or error responses. |
| **ADMIN** | Seeded initially via secure CLI command. Can review, approve, prioritize, assign, reassign, verify, and close requests; manage reference data; manage user accounts; inspect audit logs. | Full administrative visibility, including requester identity and complete audit histories. |

---

## Project Structure

```text
CampuFix/
├── frontend/               # React client (Vite, Tailwind, React Router)
│   ├── src/
│   │   ├── components/     # UI components (Layout, ProtectedRoute, etc.)
│   │   ├── features/
│   │   │   ├── auth/       # AuthContext and session management
│   │   │   └── reference-data/ # LocationSelector and AdminReferenceDataPage
│   │   ├── lib/            # Centralized API client and Supabase client
│   │   ├── pages/          # Status, Login, Register, Profile, Locations, Requests, NotFound
│   │   └── types/          # Shared frontend TypeScript definitions
├── backend/                # Express REST API (TypeScript, Prisma, Zod)
│   ├── prisma/             # Schema definitions, migrations, and seed scripts
│   ├── src/
│   │   ├── config/         # Environment, Prisma, and Supabase client configs
│   │   ├── middleware/     # Auth, role authorization, rate limiting, request logging, error handling
│   │   ├── modules/        # Modular domains (auth, users, invitations, email, audit, reference-data, maintenance-requests)
│   │   └── scripts/        # Administrative CLI scripts (seed-admin)
│   └── tests/              # Automated Vitest integration & E2E test suites (10 suites, 84 tests)
├── shared/                 # Shared contracts (API_CONTRACT.md, openapi.yaml, DATABASE_OVERVIEW.md)
├── .gitignore
└── README.md
```

---

## Requirements

- **Node.js**: v20+ LTS recommended
- **npm**: v9+
- **Git**
- **Supabase Account**: A Supabase project with PostgreSQL and Auth enabled

---

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/ravenc3/CampuFix.git
cd CampuFix
```

### 2. Install Dependencies

Install backend dependencies:
```bash
cd backend
npm install
```

Install frontend dependencies:
```bash
cd ../frontend
npm install
```

### 3. Environment Configuration

#### Backend (`backend/.env`):
Copy `backend/.env.example` to `backend/.env`:
```bash
cp backend/.env.example backend/.env
```
Fill in the required values:
- `DATABASE_URL`: Transaction pooler connection string (port 6543) for runtime queries.
- `DIRECT_URL`: Direct session connection string (port 5432) for Prisma migrations.
- `SUPABASE_URL` & `SUPABASE_ANON_KEY`: Supabase project URL and anon public key.
- `SUPABASE_SERVICE_ROLE_KEY`: Service role key (used for server-side auth administration and seed).
- `ADMIN_SEED_SECRET`: Random secret string (>= 16 chars) required for the initial admin seed command.
- `APP_BASE_URL`: Frontend URL (default `http://localhost:5173`).
- `SMTP_*`: (Optional) Free SMTP credentials (e.g. Gmail app password) for sending technician invitation emails.

#### Frontend (`frontend/.env`):
Copy `frontend/.env.example` to `frontend/.env`:
```bash
cp frontend/.env.example frontend/.env
```
Fill in:
- `VITE_API_BASE_URL`: Backend API URL (default `http://localhost:5000`).
- `VITE_SUPABASE_URL`: Supabase project URL.
- `VITE_SUPABASE_ANON_KEY`: Supabase anon public key.

*Never commit `.env` files or expose service-role keys to the frontend.*

---

### 4. Database Setup, Migrations & Initial Reference Data Seed

Deploy database migrations, generate the Prisma client, and seed the two initial campuses (`Engineering Faculty Campus` and `Main Campus`):
```bash
cd backend
npm run prisma:generate
npm run prisma:deploy
npm run prisma:seed
```

---

### 5. Seeding the Initial Administrator

Administrative accounts cannot be created via public registration. To create the first administrator safely:

1. Configure `ADMIN_SEED_SECRET`, `ADMIN_SEED_EMAIL`, and `ADMIN_SEED_PASSWORD` in `backend/.env`.
2. Run the secure seed script:
```bash
cd backend
npm run seed:admin -- --confirm <YOUR_ADMIN_SEED_SECRET>
```
The command verifies matching confirmation, creates the admin profile idempotently if none exists, and never prints secrets. Remove `ADMIN_SEED_PASSWORD` from `.env` afterwards.

---

### 6. Running Development Servers

Start the Express backend (`http://localhost:5000`):
```bash
cd backend
npm run dev
```

In another terminal, start the Vite frontend (`http://localhost:5173`):
```bash
cd frontend
npm run dev
```

---

## Testing & Quality Checks

### Backend:
```bash
cd backend
npm run typecheck    # TypeScript strict check (tsc --noEmit)
npm run lint         # TypeScript lint check
npm test             # Vitest test suite (84 automated tests across 10 test suites)
npm run build        # Production build
```

### Frontend:
```bash
cd frontend
npm run lint         # ESLint check
npm run typecheck    # TypeScript project-reference check (tsc -b --noEmit)
npm run build        # Production client build (tsc -b && vite build)
```

---

## Local Demo Guide (Test Accounts, E2E Walkthrough & Troubleshooting)

### Preparing Test Accounts for All Roles

Use separate non-production test accounts for **Administrator**, **Student/Staff**, **Technician A**, and **Technician B**:

1. **Administrator (`ADMIN`)**:
   - Seeded via `cd backend && npm run seed:admin -- --confirm <ADMIN_SEED_SECRET>` using `ADMIN_SEED_EMAIL` and `ADMIN_SEED_PASSWORD` in `backend/.env`.
   - Sign in at `http://localhost:5173/login`.
   - Optional: Open **Reference Data** (`/reference-data`) to create campus blocks, floors, and rooms under `Engineering Faculty Campus` (`ENG`) or `Main Campus` (`MAIN`).
2. **Technician A & Technician B (`TECHNICIAN`)**:
   - Sign in as **Administrator** and open **Users & Technicians** (`/admin/users`).
   - Invite Technician A and Technician B by email via the **Invite Technician** form.
   - Open each invitation link (`/accept-invitation?token=...`, sent via email or displayed directly in development mode when SMTP is unconfigured) to set each technician's display name and password.
3. **Student/Staff (`STUDENT / STAFF`)**:
   - Open `http://localhost:5173/register` and register a student/staff account. Public registration always creates `STUDENT / STAFF`.

### Main End-to-End Demo Scenario (Steps 1–16)

1. **Student/Staff** registers at `/register` and logs in at `/login`.
2. **Student/Staff** opens `/requests` and submits a maintenance request (`status: SUBMITTED`).
3. **Administrator** logs in at `/login`, opens `/requests`, inspects the request (including reporter identity), and moves it to **Under Review** (`SUBMITTED → UNDER_REVIEW`).
4. **Administrator** sets priority (`LOW`, `MEDIUM`, `HIGH`, or `URGENT`) and **Approves** the request (`UNDER_REVIEW → APPROVED`).
5. **Administrator** assigns **Technician A** (`APPROVED → ASSIGNED`).
6. **Technician A** logs in, opens `/requests`, views the assigned request (confirming zero reporter identity is present), clicks **Start Work** (`ASSIGNED → IN_PROGRESS`), enters **Resolution Notes**, and clicks **Mark as Resolved** (`IN_PROGRESS → RESOLVED`).
7. **Administrator** logs back in, verifies the resolution notes, and clicks **Verify & Close Request** (`RESOLVED → CLOSED`).
8. **Student/Staff** views the request on `/requests` and verifies the final `CLOSED` status, resolution notes, and complete chronological status history.

### Troubleshooting

- **`Can't reach database server` (`*:6543` / `*:5432`)**: Ensure `DATABASE_URL` (transaction pooler, port `6543` with `?pgbouncer=true`) and `DIRECT_URL` (direct session, port `5432`) are set in `backend/.env` and outbound connections to Supabase are permitted.
- **CORS / Network Errors**: Ensure `CORS_ORIGIN=http://localhost:5173` in `backend/.env` and `VITE_API_BASE_URL=http://localhost:5000` in `frontend/.env`.
- **Invitation Email Delivery in Local Dev**: When `SMTP_HOST` is not configured or unreachable in development (`NODE_ENV=development`), the API returns `inviteUrl` directly so `/accept-invitation?token=...` can be opened immediately from the Admin Users screen.
- **Expired Session / `401 UNAUTHORIZED`**: Sign out and sign back in at `/login` to obtain a fresh Supabase JWT.

---

## Key Implemented API Endpoints (`/api/v1`)

- **Health Checks**:
  - `GET /api/v1/health` — Service health and uptime
  - `GET /api/v1/health/db` — PostgreSQL connectivity check
- **Authentication & Lifecycle**:
  - `POST /api/v1/auth/register` — Public registration (`STUDENT` or `STAFF` only)
  - `POST /api/v1/auth/login` — Sign in and return Supabase session + trusted CampuFix profile
  - `POST /api/v1/auth/logout` — Authenticated session revocation
  - `POST /api/v1/auth/forgot-password` — Generic password recovery (prevents account enumeration)
  - `GET /api/v1/auth/invitations/validate?token=...` — Validate invitation token
  - `POST /api/v1/auth/invitations/accept` — Invitee sets password and activates `TECHNICIAN` or `ADMIN` account
  - `POST /api/v1/admin/invitations` — Admin invites technician or admin (token hash stored, raw token never saved)
  - `GET /api/v1/auth/me` — Authenticated profile verification via Supabase JWT
- **User Management**:
  - `GET /api/v1/users/me` — Current user profile
  - `PATCH /api/v1/users/me` — Update display name (role escalation rejected)
  - `GET /api/v1/users` — Admin-only paginated user listing
  - `GET /api/v1/users/:userId` — Fetch user profile (own account or admin)
  - `PATCH /api/v1/users/:userId/status` — Admin-only account suspension/activation
- **Audit & Governance**:
  - `GET /api/v1/admin/audit-logs` — Admin-only audit logs (with automatic secret scrubbing)
- **Campuses & Reference Data**:
  - `GET /api/v1/campuses`, `GET /api/v1/campuses/:campusId`, `POST /api/v1/campuses`, `PATCH /api/v1/campuses/:campusId` — Campus lookup and admin management (`Engineering Faculty Campus` and `Main Campus` seeded initially)
  - `GET /api/v1/campuses/:campusId/blocks`, `POST /api/v1/campuses/:campusId/blocks`, `PATCH /api/v1/blocks/:blockId` — Block hierarchy lookup and admin management
  - `GET /api/v1/blocks/:blockId/floors`, `POST /api/v1/blocks/:blockId/floors`, `PATCH /api/v1/floors/:floorId` — Floor hierarchy lookup and admin management
  - `GET /api/v1/floors/:floorId/rooms`, `POST /api/v1/floors/:floorId/rooms`, `PATCH /api/v1/rooms/:roomId` — Room/classroom hierarchy lookup and admin management
  - `GET /api/v1/categories`, `GET /api/v1/categories/:categoryId`, `POST /api/v1/categories`, `PATCH /api/v1/categories/:categoryId` — Maintenance category lookup and admin management
  - `POST /api/v1/locations/validate` — Validates `Campus → Block (optional) → Floor (optional) → Room (optional)` hierarchy and common area details
- **Maintenance Requests**:
  - `POST /api/v1/requests` — Submit a maintenance request (`STUDENT` or `STAFF` only; requires `title` 5–120 chars, `description` 20–2,000 chars, active category, `campusId`, and `blockId`; assigns unique `requestNumber`, `SUBMITTED` status, and default `MEDIUM` priority; supports `Idempotency-Key`)
  - `GET /api/v1/requests` — Paginated, filterable request listing (own requests for `STUDENT`/`STAFF`, all requests with reporter identity for `ADMIN`, assigned requests with privacy-safe DTOs for `TECHNICIAN`)
  - `GET /api/v1/requests/:requestId` — Role-specific request detail (reporter identity omitted for technicians)
  - `POST /api/v1/requests/:requestId/attachments` — Upload 1–5 verified images (JPG/JPEG/PNG/WEBP, ≤ 5 MB each, max 5 per request)
  - `GET /api/v1/requests/:requestId/attachments/:attachmentId` — Private authenticated attachment download
  - `DELETE /api/v1/requests/:requestId/attachments/:attachmentId` — Owner/Admin attachment removal
  - `POST /api/v1/requests/:requestId/cancel` — Eligible owner cancellation before work begins (`SUBMITTED`, `UNDER_REVIEW`, `APPROVED`, `ASSIGNED` → `CANCELLED`)
  - `GET /api/v1/requests/:requestId/status-history` — Status transition history (privacy-safe DTOs for technicians and students)
  - `GET /api/v1/requests/:requestId/assignment-history` — Technician assignment and reassignment history
- **Administrative & Technician Request Workflow**:
  - `POST /api/v1/requests/:requestId/review` — Admin moves request from `SUBMITTED` to `UNDER_REVIEW`
  - `POST /api/v1/requests/:requestId/approve` — Admin approves request from `UNDER_REVIEW` to `APPROVED`
  - `POST /api/v1/requests/:requestId/reject` — Admin rejects request from `SUBMITTED` or `UNDER_REVIEW` to `REJECTED`
  - `PATCH /api/v1/requests/:requestId/priority` — Admin sets priority (`LOW`, `MEDIUM`, `HIGH`, `URGENT`) on active requests
  - `POST /api/v1/requests/:requestId/assign` — Admin assigns an active technician (`APPROVED` → `ASSIGNED`)
  - `POST /api/v1/requests/:requestId/reassign` — Admin reassigns an active technician (`ASSIGNED` or `IN_PROGRESS` → `ASSIGNED`; enforces single active assignment)
  - `POST /api/v1/requests/:requestId/start` — Assigned technician starts work (`ASSIGNED` → `IN_PROGRESS`)
  - `POST /api/v1/requests/:requestId/resolve` — Assigned technician records resolution notes and marks work resolved (`IN_PROGRESS` → `RESOLVED`)
  - `POST /api/v1/requests/:requestId/close` — Admin verifies resolved work and closes request (`RESOLVED` → `CLOSED`)

---

## Implementation Progress

| Phase | Name | Status | Summary |
|---|---|---|---|
| **P01** | Project Foundation | **COMPLETE** | Express backend, Vite React client, health check, CORS, error handling. |
| **P02** | Supabase & Database | **COMPLETE** | Prisma schema, 10 domain models, migrations, DB health check. |
| **P03** | Authentication Foundation | **COMPLETE** | Supabase Auth integration, registration, login, JWT verification, session persistence. |
| **P04** | Email & Account Lifecycle | **COMPLETE** | Technician invitations, password recovery, SMTP mailer, secure admin seed CLI. |
| **P05** | Authorization & Security | **COMPLETE** | Role-based middleware, account suspension, audit logging, request ownership, reporter privacy isolation, rate limiting. |
| **P06** | Reference Data | **COMPLETE** | Campus (`ENG`, `MAIN`), block, floor, room, and category management, hierarchy validation, and location selector UI. |
| **P07** | Maintenance Requests | **COMPLETE** | Request creation, role-scoped retrieval & DTOs, filtering, pagination, initial status history, and eligible owner cancellation. |
| **P08** | Request Workflow | **COMPLETE** | Administrative and technician workflow transitions (`review`, `approve`, `reject`, `priority`, `assign`, `reassign`, `start`, `resolve`, `close`) with full status and assignment history preservation. |
| **P09** | Frontend API Integration | **COMPLETE** | Connected all role-specific workflow screens, forms, and actions to real backend endpoints with zero mock data. |
| **P10** | E2E Verification & Demo | **COMPLETE** | Full multi-role E2E lifecycle verification, security/privacy verification, and local demo documentation. |
