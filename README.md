<div align="center">

# 🛠️ CampuFix

### University Campus Maintenance Management System

*A full-stack campus facility maintenance platform for structured issue reporting, role-based triage & technician dispatch, and privacy-preserving repair tracking.*

<p>
  <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
  <img src="https://img.shields.io/badge/Vite-8-646CFF?style=flat-square&logo=vite&logoColor=white" alt="Vite" />
  <img src="https://img.shields.io/badge/Node.js-22+-339933?style=flat-square&logo=node.js&logoColor=white" alt="Node.js" />
  <img src="https://img.shields.io/badge/TypeScript-5+-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
  <img src="https://img.shields.io/badge/Express-5.3-000000?style=flat-square&logo=express&logoColor=white" alt="Express 5" />
  <img src="https://img.shields.io/badge/Prisma-6.19-2D3748?style=flat-square&logo=prisma&logoColor=white" alt="Prisma 6" />
  <img src="https://img.shields.io/badge/PostgreSQL-Supabase-3ECF8E?style=flat-square&logo=supabase&logoColor=white" alt="Supabase" />
  <img src="https://img.shields.io/badge/Vitest-5.1-6E9F18?style=flat-square&logo=vitest&logoColor=white" alt="Vitest" />
</p>

<p>
  <a href="#-overview">Overview</a> •
  <a href="#-core-features">Core Features</a> •
  <a href="#-request-lifecycle">Lifecycle</a> •
  <a href="#-roles--privacy-boundaries">Roles &amp; Privacy</a> •
  <a href="#-architecture">Architecture</a> •
  <a href="#-getting-started">Getting Started</a> •
  <a href="#-api-surface">API Surface</a> •
  <a href="#-documentation">Documentation</a> •
  <a href="#-project-team">Team</a>
</p>

</div>

---

## 🎯 Overview

University campuses generate a steady stream of facility issues across buildings, classrooms, labs, and common areas. **CampuFix** replaces ad-hoc emails and paper logs with a structured, auditable maintenance workflow tailored to three operational perspectives:

| Perspective | Role in the System |
| :--- | :--- |
| 🎓 **Students & Staff** | Submit maintenance tickets with exact `Campus → Block → Floor → Room` locations, attach verified photo evidence, cancel own tickets before admin approval or technician assignment, sign in with email/password or Google OAuth, and track ticket progress in real time. |
| 🛡️ **Administrators** | Review incoming requests, assign priority levels (`LOW`–`HIGH`), approve or reject submissions, dispatch or reassign technicians, manage campus reference data, and audit system activity. |
| 🔧 **Technicians** | Work from a focused queue of assigned repairs with clear location details, attachments, and resolution notes—**without ever seeing the reporter's personal identity**. |

---

## ✨ Core Features

### 🔐 Identity, Authentication & Google OAuth Sync
- **Supabase Auth + Database Profiles:** Authenticates requests via Supabase JWTs and resolves authorization strictly from PostgreSQL (`user_profiles`), never trusting client-editable JWT metadata.
- **Google OAuth Sync:** Dedicated `POST /api/v1/auth/google-sync` endpoint (with `/api/auth/google-sync` alias) verifies OAuth access tokens via the Supabase Admin client and safely upserts `UserProfile` records—provisioning new accounts as `STUDENT`, preserving existing roles, rejecting suspended accounts, and blocking silent identity relinking on email conflicts.
- **Enumeration-Safe Recovery & Controlled Onboarding:** Signup verification links route to `${APP_BASE_URL}/verify-email` and password recovery (`POST /api/v1/auth/forgot-password`) returns uniform responses routing recovery links to `${APP_BASE_URL}/reset-password`. Technicians and Administrators are onboarded exclusively via admin-issued expiring email invitations or the guarded first-admin CLI bootstrap.

### 🎟️ End-to-End Maintenance Request Workflow
- Every ticket receives a concurrency-safe, human-readable number (`CF-YYYY-NNNNNN`).
- Supports `Idempotency-Key` request deduplication to prevent accidental duplicate submissions.
- Enforces strict state-machine transitions with PostgreSQL row-level locking (`SELECT ... FOR UPDATE`) and conditional updates across workflow actions (`review`, `approve`, `reject`, `priority`, `assign`, `reassign`, `start`, `resolve`, `cancel`) to prevent concurrent races and duplicate history entries.
- **Pre-Approval Requester Cancellation & Durable Locks:** Original `STUDENT` and `STAFF` requesters may cancel their own request only from `SUBMITTED` or `UNDER_REVIEW` before any Administrator approval or Maintenance Technician assignment has ever occurred. Approval or assignment permanently locks cancellation via durable `RequestStatusHistory` and `AssignmentHistory` checks (`409 CANCELLATION_LOCKED`), while repeated cancellation attempts return a safe conflict response (`409 REQUEST_ALREADY_CANCELLED`) without duplicating history or audit records.
- **Terminal Read-Only States:** `RESOLVED`, `REJECTED`, and `CANCELLED` are final, read-only states (post-resolution transitions are disabled; original records, ticket numbers, ownership, timestamps, attachments, and full status/assignment history are preserved).

### 🏛️ Hierarchical Campus & Category Reference Data
- **Location Hierarchy:** Structured `Campus → Block → Floor → Room` model (seeded with `Engineering Faculty Campus` and `Main Campus`) paired with optional `additionalLocationDetails` for hallways and outdoor areas.
- **Standardized Categories:** 8 maintenance categories—*Electrical & Lighting*, *Plumbing & Water*, *Heating & Cooling*, *Classroom IT & AV*, *Furniture & Fixtures*, *Building & Facilities*, *Cleaning & Sanitation*, and *Other*.

### 📸 Verified Private Photo Attachments
- Up to **5 images** per request (`JPG`, `JPEG`, `PNG`, `WEBP`), max **5 MB** per file.
- Server-side **magic-byte verification, full image decoding/re-encoding, and EXIF metadata stripping (`sharp`)** validate uploaded files before storing them in a **private Supabase Storage bucket** (`request-attachments`, `public: false`) and streaming them exclusively through authenticated, role-authorized API endpoints.
- Requester attachment mutations (add, replace, remove) are atomically guarded (`FOR UPDATE`) and permanently locked once a request leaves `SUBMITTED`/`UNDER_REVIEW` or has ever been approved or assigned.

### 📜 Governance, Security & Auditability
- **Immutable History:** Every status transition (`RequestStatusHistory`) and technician dispatch (`AssignmentHistory`) is recorded chronologically.
- **System Audit Logs:** Sensitive administrative operations (account status updates, invitations, admin bootstrap) are recorded in `AuditLog` with automatic secret and token redaction.
- **Hardened HTTP Pipeline:** Strict CORS allowlist, least-privilege security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Cross-Origin-Resource-Policy`), per-route rate limiting, Zod schema validation, and explicit role-specific response DTOs.

---

## 🔄 Request Lifecycle

```mermaid
stateDiagram-v2
    [*] --> SUBMITTED: Student / Staff submits
    SUBMITTED --> UNDER_REVIEW: Admin reviews
    SUBMITTED --> REJECTED: Admin rejects
    SUBMITTED --> CANCELLED: Owner cancels (pre-approval)

    UNDER_REVIEW --> APPROVED: Admin approves
    UNDER_REVIEW --> REJECTED: Admin rejects
    UNDER_REVIEW --> CANCELLED: Owner cancels (pre-approval)

    APPROVED --> ASSIGNED: Admin assigns technician

    ASSIGNED --> IN_PROGRESS: Technician starts work
    ASSIGNED --> ASSIGNED: Admin reassigns

    IN_PROGRESS --> RESOLVED: Technician resolves with notes
    IN_PROGRESS --> ASSIGNED: Admin reassigns

    RESOLVED --> [*]
    REJECTED --> [*]
    CANCELLED --> [*]
```

> [!NOTE]
> `RESOLVED`, `REJECTED`, and `CANCELLED` are final, read-only states (`RESOLVED` is the final successful state with no post-resolution transition). Administrator approval or Technician assignment permanently locks requester cancellation and attachment mutations—even if status later changes or an assignment is removed.

---

## 🛡️ Roles & Privacy Boundaries

> [!IMPORTANT]
> All permission checks and data-visibility rules are enforced on the backend against `user_profiles`. Role-specific DTOs guarantee that reporter identity fields are stripped before responses leave the API for technicians.

| Role | Onboarding | Capabilities | Privacy Boundary |
| :--- | :--- | :--- | :--- |
| **`STUDENT`** | Public self-registration or Google OAuth | Submit requests, upload/replace/delete attachments and cancel own tickets (only before approval/assignment), track progress | Can view and manage **only their own** submitted requests |
| **`STAFF`** | Public self-registration | Submit requests, upload/replace/delete attachments and cancel own tickets (only before approval/assignment), track progress | Can view and manage **only their own** submitted requests |
| **`TECHNICIAN`** | Admin-only email invitation | View assigned tickets, start work, resolve with resolution notes | **Strict reporter isolation:** never receives reporter ID, name, or email in any endpoint or history |
| **`ADMIN`** | Guarded CLI bootstrap or Admin invitation | Triage, prioritize (`LOW`–`HIGH`), approve/reject, assign/reassign technicians, manage users & reference data, inspect audit logs | Full operational and audit visibility |

---

## 🏗️ Architecture

CampuFix is structured as a **modular monolith** REST API (`backend/`) paired with a React + TypeScript + Vite single-page application (`frontend/`), integrated through the contracts in `shared/`.

```mermaid
flowchart LR
    Client["Frontend Client<br/>(React / TypeScript / Vite)"] -->|HTTPS + Bearer JWT| API["Express 5 Modular Monolith<br/>(CORS • Rate Limit • Zod • RBAC)"]
    API -->|JWT Verification & OAuth| Auth["Supabase Auth"]
    API -->|Prisma ORM v6| DB[("PostgreSQL<br/>(Supabase)")]
    API -->|Authenticated Private I/O| Storage["Supabase Storage<br/>(Private Bucket)"]
    API -->|Invitation Emails| SMTP["SMTP / Nodemailer"]
```

### Technology Stack

| Layer | Technologies |
| :--- | :--- |
| **Frontend Client** | React 19, TypeScript, Vite, React Router, Supabase JS client ([`frontend/README.md`](frontend/README.md)) |
| **Backend API** | Node.js, Express 5, TypeScript, Zod v4, sharp, Nodemailer |
| **Database & ORM** | PostgreSQL (Supabase), Prisma ORM v6 (transaction pooler + direct migration URL) |
| **Identity & Auth** | Supabase Auth (Email/Password, Google OAuth sync, server-side JWT verification) |
| **Testing & Verification** | Vitest v5, Supertest (isolated contract, attachment sanitization, technician concurrency, and cancellation lock suites; integration & E2E tests; read-only DB security audit & restore verification scripts), ESLint |

### Domain Modules (`backend/src/modules`)

| Module | Responsibility |
| :--- | :--- |
| `auth` | Registration, login, Google OAuth sync, logout, password recovery, `/me` profile lookup |
| `users` | Authenticated user profile management and admin user administration |
| `invitations` | Admin-only creation, validation, and acceptance of Technician & Admin invitations |
| `reference-data` | Hierarchical Campus / Block / Floor / Room & Category management and location validation |
| `maintenance-requests` | Ticket creation, idempotency, workflow state transitions, technician assignment, history, and private photo attachments |
| `admin` | Admin operational dashboard overview, read-only aggregated maintenance reports, and guarded CLI bootstrap |
| `audit` | Immutable administrative audit trail with secret redaction |
| `email` | SMTP delivery for account lifecycle and invitation emails |

---

## 🚀 Getting Started

### Prerequisites

- **Node.js `22.12` or newer** (or another supported Node.js LTS release meeting Vite's minimum of `20.19` or `22.12`).
- **npm `9` or newer** (using the npm bundled with your Node.js installation is recommended).
- **Git**

### 1. Configure Environment Variables

- **Backend:** Copy [`backend/.env.example`](backend/.env.example) to `backend/.env` and fill in your Supabase, PostgreSQL, and SMTP values.
- **Frontend:** Copy [`frontend/.env.example`](frontend/.env.example) to `frontend/.env`:

```bash
# Windows
copy frontend\.env.example frontend\.env

# macOS / Linux
cp frontend/.env.example frontend/.env
```

Set the Supabase project URL and browser-safe anon/publishable key in `frontend/.env`. Never place a Supabase service-role key, private key, or other server secret in the frontend. For local development, `VITE_API_BASE_URL` defaults to `http://localhost:5000` (used by the Vite `/api` proxy); for a deployed frontend, set it to the deployed backend base URL without an `/api` suffix.

> [!CAUTION]
> **Keep `.env` files private.** Root `.gitignore` excludes `.env` and `.env.*` while allowing `.env.example` to be committed. Frontend `VITE_` variables are embedded in the browser bundle, so only public configuration and publishable keys belong there.

### 2. Install Dependencies

Install frontend and backend dependencies from the repository root:

```bash
npm --prefix frontend ci
npm --prefix backend install
```

### 3. Run Locally

Run the backend and frontend in separate terminals from the repository root:

| Command | What it does |
| :--- | :--- |
| `npm --prefix backend run dev` | Starts the Express 5 API in watch mode (default `http://localhost:5000`). |
| `npm --prefix backend run typecheck` | Type-checks the backend TypeScript source. |
| `npm --prefix backend test` | Runs the Vitest backend test suites. |
| `npm --prefix frontend run dev` | Starts Vite's development server with hot reload (default `http://localhost:5173`) and proxies `/api` to `VITE_API_BASE_URL`. |
| `npm --prefix frontend run lint` | Checks frontend source with ESLint. |
| `npm --prefix frontend run build` | Runs the TypeScript project build (`tsc -b`) and builds optimized assets into `frontend/dist/`. |
| `npm --prefix frontend run preview` | Serves the built frontend locally for a production-build check (default `http://localhost:4173`). |

---

## 🔌 API Surface

All primary routes are versioned under `/api/v1` (with `/api/health` and `/api/auth/google-sync` also exposed at the root `/api` namespace).

<details>
<summary><strong>View API route groups</strong></summary>

| Group | Base Path | Highlights |
| :--- | :--- | :--- |
| **Health** | `/api/health`, `/api/v1/health` | Service liveness & readiness |
| **Auth** | `/api/v1/auth` | `POST /register`, `POST /login`, `POST /google-sync` (alias: `/api/auth/google-sync`), `POST /logout`, `POST /forgot-password`, `GET /me`, `/invitations/*` |
| **Users** | `/api/v1/users`, `/api/v1/admin/users` | Authenticated profile & admin user management (roles, account status) |
| **Invitations** | `/api/v1/admin/invitations` | Admin-only Technician & Admin invitation lifecycle |
| **Reference Data** | `/api/v1/{campuses,blocks,floors,rooms,categories,locations}` | Campus location hierarchy lookup, validation, and admin management (`/api/v1/admin/*`) |
| **Maintenance Requests** | `/api/v1/requests` | Ticket creation (`Idempotency-Key`), role-scoped listing & details, pre-approval owner cancellation (`POST /:requestId/cancel`), atomic admin/technician workflow transitions, history, and private sanitized attachments (upload, download, replace, delete) |
| **Admin Dashboard & Reports** | `/api/v1/admin/dashboard`, `/api/v1/admin/reports` | Admin operational status overview (`GET /overview`) and filtered, read-only aggregated maintenance reports (`GET /`) |
| **Audit Logs** | `/api/v1/admin/audit-logs` | Admin inspection of immutable system audit events |

</details>

<details>
<summary><strong>View repository structure</strong></summary>

```text
CampuFix/
├── backend/                     # Express 5 + TypeScript + Prisma modular-monolith API
│   ├── prisma/                  # Prisma schema, SQL migrations, and seed script
│   ├── scripts/                 # Read-only DB security audit & isolated restore verification scripts
│   ├── src/
│   │   ├── config/              # Environment validation, Prisma & Supabase clients
│   │   ├── middleware/          # Auth, RBAC authorize, rate limiting, logging, error handling
│   │   ├── modules/             # Domain modules (auth, users, invitations, reference-data,
│   │   │                        #   maintenance-requests, audit, email, admin)
│   │   └── scripts/             # Guarded first-admin CLI bootstrap
│   └── tests/                   # Isolated suites (contracts, Google OAuth sync, attachment sanitization &
│                                #   lifecycle locks, technician concurrency, pre-approval cancellation),
│                                #   integration tests, and E2E verification suites
├── frontend/                    # React 19 + TypeScript + Vite single-page application
│   ├── public/                  # Static assets (logos, favicon)
│   └── src/
│       ├── components/          # Shared layout, routing guards, navigation, and UI primitives
│       ├── features/            # Auth, dashboard, home, profile, and maintenance request workflows
│       └── lib/                 # API client, Supabase client, health check, and localization context
├── shared/                      # Cross-stack API & database contracts
│   ├── API_CONTRACT.md          # REST API specification (/api/v1)
│   ├── DATABASE_OVERVIEW.md     # Core entities, relationships, and privacy rules
│   ├── INTEGRATION_GUIDE.md     # Frontend-to-backend integration guide
│   └── openapi.yaml             # OpenAPI 3 specification
└── docs/sprint-1-readiness/     # Architecture boundaries, security audits & operational runbooks
```

</details>

---

## 📚 Documentation

| Document | Description |
| :--- | :--- |
| [**Frontend README**](frontend/README.md) | Frontend environment setup, architecture, scripts, and troubleshooting |
| [**API Contract**](shared/API_CONTRACT.md) · [**OpenAPI Spec**](shared/openapi.yaml) | Complete REST endpoint specification, request/response schemas, and error codes |
| [**Database Overview**](shared/DATABASE_OVERVIEW.md) | Core entities, relational constraints, and privacy boundaries |
| [**Frontend–Backend Integration Guide**](shared/INTEGRATION_GUIDE.md) | Auth token flow, client architecture, and DTO expectations |
| [**Sprint 1 Readiness & Runbooks**](docs/sprint-1-readiness/README.md) | Modular-monolith boundaries, DB privilege audits, backup/restore verification, identity reconciliation, and admin recovery |

---

## 👥 Project Team

| Member | Responsibility |
| :--- | :--- |
| **Mustafa** | Product Owner |
| **Maya** | Scrum Master |
| **Darin** | Customer Representative |
| **Mesa** | Frontend Developer |
| **Temim** | Backend Developer |
| **Melek** | Tester |
