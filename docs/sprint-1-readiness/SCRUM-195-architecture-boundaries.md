# SCRUM-195: Modular-Monolith Architecture Boundaries

## 1. Purpose
Document the existing modular-monolith architecture of the CampuFix backend (`backend/src/`), its request lifecycle, module ownership, strict dependency rules, and clean extension points for Sprint 1 work—without modifying or rebuilding existing architecture.

## 2. Request Lifecycle Diagram

```mermaid
flowchart LR
    Client["Client (Web / API Consumer)"] --> SecHeaders["Security Headers & requestLogger"]
    SecHeaders --> CORS["Strict CORS Allowlist (env.CORS_ORIGIN)"]
    CORS --> BodyParser["JSON Body Parser (100kb; 35mb on /attachments)"]
    BodyParser --> RateLimit["apiRateLimiter (/api/v1) & Route Limiters"]
    RateLimit --> AuthN["authenticate (Bearer JWT -> Supabase Auth -> UserProfile)"]
    AuthN --> AuthZ["authorize (requireAdmin / requireRole / ownership)"]
    AuthZ --> Controller["Module Routes & Controllers (Zod validation)"]
    Controller --> Service["Module Services (Business Rules & Transactions)"]
    Service --> DTO["Explicit Selectors & Role-Safe DTO Mappers"]
    Service --> Prisma["Prisma Client (DATABASE_URL)"]
    Service --> SupaAdmin["Supabase Admin / Anon Client"]
    Prisma --> PG[("PostgreSQL (Supabase)")]
    SupaAdmin --> SupaAuth[("Supabase Auth")]
    Controller -.->|"Errors"| ErrHandler["errorHandler (AppError / ZodError / Redaction)"]
```

## 3. Module & Directory Ownership Map

| Path (`backend/src/`) | Responsibilities | API / Data Ownership |
| :--- | :--- | :--- |
| `server.ts` | Process bootstrap, binds `createApp()` to `env.PORT` | None (entrypoint) |
| `app.ts` | Express app wiring: security headers, CORS allowlist, JSON limits, `/api/v1` router mounting, `notFoundHandler`, `errorHandler` | Top-level HTTP pipeline |
| `config/env.ts` | Zod-validated environment parsing (`parseEnv`, `parseCorsAllowlist`) | Runtime configuration |
| `config/prisma.ts` | Singleton `PrismaClient` & `checkDatabaseConnection()` | PostgreSQL connection pool |
| `config/supabase.ts` | Lazy singletons `getSupabaseClient()` (anon/publishable) & `getSupabaseAdminClient()` (service role) | Supabase Auth clients |
| `middleware/auth.middleware.ts` | `authenticate`: extracts Bearer JWT, verifies via `verifyAccessToken`, checks email verification & `AccountStatus.SUSPENDED`, attaches `req.authUser` and `req.userProfile` | Authentication boundary |
| `middleware/authorize.ts` | `getAuthenticatedProfile`, `requireRole`, `requireAdmin`, `requireTechnician`, `requireStudent`, `requireStaff`, `requireStudentOrStaff`, `assertOwnAccountOrAdmin` | RBAC & account guards |
| `middleware/errorHandler.ts` | `AppError`, `notFoundHandler`, `redactSensitiveErrorData`, `errorHandler` (maps `AppError`, `ZodError`, `SyntaxError`) | Standardized error JSON |
| `middleware/rateLimiter.ts` | `apiRateLimiter`, `requestsRateLimiter`, and auth/route limiters | Rate limiting |
| `middleware/requestLogger.ts` | HTTP request logging | Request telemetry |
| `routes/health.routes.ts` | `/api/health`, `/api/v1/health`, `/api/v1/health/db` | Health & DB readiness |
| `modules/auth/` | `registerPublicUser`, `loginUser`, `logoutUser`, `requestPasswordRecovery`, `getOrCreateProfileForAuthUser`, `auth.dto.ts`, `auth.schema.ts` | `/api/v1/auth/*` & `UserProfile` provisioning |
| `modules/users/` | Profile retrieval, user listing, role/status management (`user.service.ts`, `user.dto.ts`) | `/api/v1/users/*`, `/api/v1/admin/users/*` |
| `modules/invitations/` | Admin-issued technician/staff invitations, hashed tokens (`tokenHash`), acceptance/revocation | `/api/v1/admin/invitations/*` & `Invitation` |
| `modules/admin/` | `seedInitialAdmin` (CLI-only initial admin bootstrap) | `UserProfile` (initial `ADMIN`) |
| `modules/audit/` | `recordAuditLog` & admin audit log queries | `/api/v1/admin/audit-logs/*` & `AuditLog` |
| `modules/reference-data/` | Campuses, Blocks, Floors, Rooms, Categories CRUD & `validateLocationHierarchy` | `/api/v1/{campuses,blocks,floors,rooms,categories,locations}` & `/api/v1/admin/*` |
| `modules/maintenance-requests/` | Request creation, `CF-YYYY-NNNNNN` numbering, workflow transitions, attachments (magic-byte check + private storage), role-specific DTOs (`ADMIN_REQUEST_SELECT`, `STUDENT_REQUEST_SELECT`, `TECHNICIAN_REQUEST_SELECT`) | `/api/v1/requests/*` & `MaintenanceRequest`, `RequestAttachment`, `RequestStatusHistory`, `AssignmentHistory` |
| `modules/email/` | `sendEmail` via Nodemailer SMTP (optional; stubbed in tests) | Outbound invitation emails |
| `scripts/seed-admin.ts` | CLI wrapper for `seedInitialAdmin` | CLI-only bootstrap |

## 4. Strict Dependency Rules
1. **HTTP Layer (`routes` / `controllers`) -> `middleware` + `modules/*/schema` + `modules/*/service`:** Controllers validate input with Zod schemas and delegate business logic to services. Controllers must never import `prisma` directly.
2. **Services -> `config/prisma`, `config/supabase`, `middleware/errorHandler`, and explicit DTOs/selectors:** Services must never return raw Prisma entities; all responses pass through `*.dto.ts` mappers using `*.select.ts` projections.
3. **Auth & RBAC Isolation:** `middleware/authorize.ts` reads `req.userProfile.role` from PostgreSQL (never from JWT `user_metadata` or request body).
4. **Cross-Module Boundaries:**
   - `maintenance-requests` may call `audit.service.ts` (`recordAuditLog`), `reference-data.service.ts` (`validateLocationHierarchy`), and `users/user.dto.ts` (`toReporterIdentityDto`, `toTechnicianSummaryDto`).
   - `admin/admin-seed.service.ts` may call `audit.service.ts`, `config/prisma.ts`, and `config/supabase.ts`.
   - `modules/*` must never import `app.ts` or `server.ts`.
   - `middleware/*` (except `auth.middleware.ts` importing `auth.service.ts` token/profile helpers) must not import feature modules.

## 5. Clean Extension Points for Sprint 1
- **New Feature Module:** Add `backend/src/modules/<feature>/` with `<feature>.{routes,controller,service,schema,dto}.ts` and mount in `backend/src/app.ts` under `/api/v1/...`.
- **New Reference/Workflow Rules:** Extend `*.schema.ts` and `*.service.ts` inside the owning module while keeping `*.select.ts` and `*.dto.ts` privacy boundaries intact (never expose `requesterId`/`requester` to `TECHNICIAN`).
- **New Background/CLI Operations:** Add scripts under `backend/src/scripts/` calling module services, never bypassing service-layer audit logging.

## 6. Acceptance Criteria Checklist
- [x] Request lifecycle documented end-to-end with Mermaid diagram.
- [x] Every directory and module in `backend/src/` mapped with responsibilities and data ownership.
- [x] Strict dependency rules and DTO/privacy boundaries documented.
- [x] Clean extension points for Sprint 1 modules defined without refactoring existing code.
