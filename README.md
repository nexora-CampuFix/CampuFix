# CampuFix

**Campus Maintenance Management System**

CampuFix is a full-stack university campus maintenance management platform that streamlines how students and staff report facility issues, how administrators triage and dispatch work, and how technicians resolve repairs—while enforcing strict role-based access control and reporter privacy.

---

## Why CampuFix?

University campuses generate continuous facility issues across buildings, classrooms, and common areas. CampuFix replaces ad-hoc emails and paper logs with a structured, auditable workflow:

- **For Students & Staff:** Submit maintenance tickets in seconds with exact campus/building/room locations, photo evidence, and real-time status tracking.
- **For Administrators:** Review incoming requests, assign priority levels, dispatch or reassign technicians, manage campus reference data, and verify completed work before closing tickets.
- **For Technicians:** Focus on assigned repair work with clear location details, attachments, and resolution notes—without ever exposing the reporter's personal identity.

---

## Key Features

### 1. End-to-End Maintenance Request Lifecycle
Every request receives a concurrency-safe, human-readable ticket number (`CF-YYYY-NNNNNN`) and supports `Idempotency-Key` deduplication to prevent accidental duplicate submissions.

```mermaid
stateDiagram-v2
    [*] --> SUBMITTED: Student / Staff submits
    SUBMITTED --> UNDER_REVIEW: Admin reviews
    SUBMITTED --> REJECTED: Admin rejects
    SUBMITTED --> CANCELLED: Owner cancels

    UNDER_REVIEW --> APPROVED: Admin approves
    UNDER_REVIEW --> REJECTED: Admin rejects
    UNDER_REVIEW --> CANCELLED: Owner cancels

    APPROVED --> ASSIGNED: Admin assigns technician
    APPROVED --> CANCELLED: Owner cancels

    ASSIGNED --> IN_PROGRESS: Technician starts work
    ASSIGNED --> ASSIGNED: Admin reassigns
    ASSIGNED --> CANCELLED: Owner cancels

    IN_PROGRESS --> RESOLVED: Technician resolves with notes
    IN_PROGRESS --> ASSIGNED: Admin reassigns

    RESOLVED --> CLOSED: Admin verifies & closes
```

### 2. Role-Based Access Control & Reporter Privacy
CampuFix enforces all permissions on the backend using database-backed profiles (`user_profiles`), never trusting client-editable JWT metadata:

| Role | Onboarding | Capabilities | Privacy Boundary |
| :--- | :--- | :--- | :--- |
| **Student / Staff** | Public self-registration | Submit requests, upload attachments, track progress, cancel eligible tickets | Can view and manage only their own submitted requests |
| **Technician** | Admin-only email invitation | View assigned tickets, start work, submit resolution notes | **Strict reporter isolation:** never receives reporter ID, name, or email in any endpoint or history |
| **Administrator** | Secure CLI bootstrap or admin invite | Triage, prioritize (`LOW`–`URGENT`), approve/reject, assign/reassign, verify & close, manage users & locations, inspect audit logs | Full operational and audit visibility |

### 3. Hierarchical Campus & Category Management
- **Location Hierarchy:** Structured `Campus → Block → Floor → Room` model (seeded with `Engineering Faculty Campus` and `Main Campus`) plus free-text `additionalLocationDetails` for hallways or outdoor common areas.
- **Standardized Categories:** 8 active maintenance categories (`Electrical & Lighting`, `Plumbing & Water`, `Heating & Cooling`, `Classroom IT & AV`, `Furniture & Fixtures`, `Building & Facilities`, `Cleaning & Sanitation`, and `Other`).

### 4. Verified Private Photo Attachments
- Up to **5 images** per request (`JPG`, `JPEG`, `PNG`, `WEBP`), max **5 MB** per file.
- Server-side **magic-byte verification** ensures uploaded files match their declared image format.
- Stored privately and served exclusively through authenticated, role-authorized API endpoints.

### 5. Governance, Security & Auditability
- **Immutable History:** Every status transition (`RequestStatusHistory`) and technician dispatch (`AssignmentHistory`) is recorded chronologically.
- **System Audit Logs:** Sensitive administrative actions (user status changes, admin bootstrap, invitations) are logged in `AuditLog` with automatic secret/token redaction.
- **Hardened API Pipeline:** Strict CORS allowlist, security headers, per-route rate limiting, Zod schema validation, and explicit role-specific DTOs.

---

## Architecture & Technology Stack

CampuFix is built as a **modular monolith** with a decoupled React client and Express REST API:

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, Supabase JS Client
- **Backend:** Node.js, Express 5, TypeScript, Prisma ORM (v6), Zod, Nodemailer, Vitest, Supertest
- **Database & Identity:** PostgreSQL (Supabase) with Prisma-managed migrations and Supabase Auth (JWT verification)

---

## Repository & Documentation Map

```text
CampuFix/
├── frontend/                  # React 19 + Vite + Tailwind CSS client
├── backend/                   # Express 5 + TypeScript + Prisma modular-monolith API
│   ├── prisma/                # Database schema, SQL migrations, and seed scripts
│   ├── scripts/               # Read-only DB security audit & isolated restore verification scripts
│   ├── src/modules/           # Domain modules (auth, users, invitations, audit, reference-data, maintenance-requests)
│   └── tests/                 # Integration, E2E, and isolated contract/bootstrap Vitest suites
├── shared/                    # API & database contracts
│   ├── API_CONTRACT.md        # REST API specification (/api/v1)
│   ├── DATABASE_OVERVIEW.md   # Core entities, relationships, and privacy rules
│   └── openapi.yaml           # OpenAPI schema
└── docs/sprint-1-readiness/   # Architecture boundaries, security audits, & operational runbooks
```

### Further Reading
- **API Contract:** [shared/API_CONTRACT.md](shared/API_CONTRACT.md) | [shared/openapi.yaml](shared/openapi.yaml)
- **Database Overview:** [shared/DATABASE_OVERVIEW.md](shared/DATABASE_OVERVIEW.md)
- **Sprint 1 Architecture, Security & Operations Docs:** [docs/sprint-1-readiness/README.md](docs/sprint-1-readiness/README.md)
