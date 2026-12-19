# SCRUM-196: Backend Git Branching, PR Review Workflow & Safe GitHub Copilot Agent Guide (Source Items 53 & 54)

## 1. Purpose & Scope
- **Jira Ticket:** SCRUM-196 (Source Items `53`, `54`)
- **Objective:** Document the existing CampuFix Git branching, pull request, peer-review, and local verification workflow, and establish safe operational rules and a mandatory verification/security checklist for GitHub Copilot (inline completions, Copilot Chat, and Copilot Coding Agent) on backend changes.
- **Safety & Non-Modification Guarantee:** No GitHub repository settings, branch-protection rules, Actions settings, Copilot org/repo settings, backend application code, database schemas, or production configurations were changed as part of this task.

---

## 2. Existing Git Branching & PR Workflow (Observed Repository State)

### 2.1 Branch Topology (`nexora-CampuFix/CampuFix`)
Observed directly from `git branch -r` and recent merge history on `origin/testing`:

| Branch | Role | Merge Direction |
| :--- | :--- | :--- |
| `main` | Stable baseline / release branch (`origin/HEAD -> origin/main`) | Receives promoted, verified releases from `testing` |
| `testing` | Shared full-stack integration branch | Receives reviewed PRs from `backend` and `frontend` (PRs #1–#33) |
| `backend` | Primary backend development branch (`backend/`, `shared/`, `docs/`) | Opens PRs into `testing` |
| `frontend` | Primary frontend development branch (`frontend/`) | Opens PRs into `testing` |
| Short-lived task branches (e.g., `SCRUM-27-request-submission`, `integrate/frontend-into-testing`, `phase0-remediation`) | Isolated workstreams or conflict-resolution branches | Merged via PR into `backend`, `frontend`, or `testing`, then pruned |

```mermaid
flowchart LR
    Task["Topic / Task Branch<br/>(optional for multi-commit or agent work)"] -->|"PR + local checks"| Backend["backend"]
    Backend -->|"PR into testing<br/>(typecheck + build + tests + review)"| Testing["testing<br/>(Full-Stack Integration)"]
    Frontend["frontend"] -->|"PR into testing"| Testing
    Testing -->|"Verified integration PR"| Main["main<br/>(Stable Release)"]
```

### 2.2 Automation & Governance Findings (Read-Only Inspection)
- **No `.github/` directory exists** at the repository root (`Test-Path .github` -> `False`): there are currently no GitHub Actions CI workflows, `CODEOWNERS`, PR templates, or `.github/copilot-instructions.md` files checked into the repository.
- **Implication:** Automated CI gates are not yet enforcing TypeScript compilation, tests, or secret scanning on GitHub. Until CI workflows are introduced in a separate approved task, **every author and reviewer must enforce the local verification and security checklist below before opening or merging any PR.**
- **Project Settings Boundary:** Per SCRUM-196 scope, no GitHub repository settings or branch protections were altered. Any future recommendation to enable branch protection on `main`/`testing` or add GitHub Actions CI must be tracked and approved separately.

---

## 3. Standard Backend Branch, PR, Review & Test Procedure

### 3.1 Branch & Commit Hygiene
1. Sync before starting work:
   ```bash
   git fetch origin
   git checkout backend
   git pull --ff-only origin backend
   ```
2. For isolated, experimental, or Copilot Coding Agent tasks, branch off `backend` (e.g., `chore/scrum-196-workflow-docs` or `fix/backend-<short-topic>`) instead of committing unverified agent output directly to `backend`.
3. Never commit directly to `main` or `testing`. All changes enter `testing` through a Pull Request.
4. Keep commits atomic and scoped, using Conventional Commit prefixes already established in this repo (`feat(backend): ...`, `fix(backend): ...`, `refactor(backend): ...`, `docs: ...`).
5. Never commit `.env`, service-role keys, database dumps, or `backend/dist/` artifacts.

### 3.2 Mandatory Local Verification Before Opening a PR
Run the following commands from the repository root (or inside `backend/`):

1. **Strict TypeScript check across `src`, `prisma`, and `tests`:**
   ```bash
   npm --prefix backend run typecheck
   ```
   *(Runs `tsc --noEmit && tsc -p prisma/tsconfig.json && tsc -p tests/tsconfig.json` under TypeScript 7 strict mode with `noUncheckedIndexedAccess` and `exactOptionalPropertyTypes`.)*
2. **Production build verification (preserves `dist/server.js` entrypoint):**
   ```bash
   npm --prefix backend run build
   ```
3. **Isolated Vitest suites (offline-safe, zero live DB/Supabase mutations):**
   ```bash
   npm --prefix backend exec vitest run tests/admin-bootstrap.isolated.test.ts tests/admin-dashboard.isolated.test.ts tests/admin-reports.isolated.test.ts tests/google-sync.isolated.test.ts tests/request-attachments.isolated.test.ts tests/request-cancellation.isolated.test.ts tests/request-contract.isolated.test.ts tests/request-queue-filters.isolated.test.ts tests/technician-progress.isolated.test.ts
   ```
   *(Or run the specific isolated suite(s) covering modified modules plus `tests/request-contract.isolated.test.ts`.)*
4. **Full integration test suite (when modifying DB queries, migrations, or auth flows, against an isolated test DB only):**
   ```bash
   npm --prefix backend test
   ```
5. **Prisma schema validation (whenever `backend/prisma/schema.prisma` is touched):**
   ```bash
   npm --prefix backend exec prisma validate
   ```
6. **Contract synchronization (whenever routes, query parameters, status codes, or DTOs change):**
   - Update [`shared/API_CONTRACT.md`](../shared/API_CONTRACT.md) and [`shared/openapi.yaml`](../shared/openapi.yaml) in the same PR.

### 3.3 Pull Request & Peer Review Procedure
1. Open a PR targeting `testing` (or `backend` if using a short-lived feature branch) with:
   - Concise summary of changes and Jira ticket reference.
   - Exact verification commands run and their observed results.
   - Explicit disclosure if GitHub Copilot or another coding agent generated or assisted with the diff.
2. **Human review requirement:** Every PR—especially any PR containing Copilot-generated code—must be reviewed line-by-line by a human maintainer checking both functional correctness and the security checklist in Section 5.
3. **Self-review before requesting review:** Inspect `git status` and `git diff` to confirm no stray files, untracked secrets, unintended schema changes, or out-of-scope edits are included.

---

## 4. Safe GitHub Copilot Agent Usage Guidelines (Backend)

### 4.1 Permitted vs. Restricted Usage Matrix

| Area | Copilot Usage Policy | Required Human Control |
| :--- | :--- | :--- |
| Isolated unit/contract tests (`*.isolated.test.ts`), DTO mappers, Zod schemas, OpenAPI/docs | **Allowed** | Run `typecheck` + `vitest`; verify assertions test real behavior (not tautologies) |
| New read-only endpoints / query filters / non-destructive services | **Allowed with review** | Verify RBAC middleware, Prisma `select` projections, and edge cases manually |
| Authentication, RBAC (`auth.middleware.ts`, `authorize.ts`), Google OAuth sync, invitations | **High-Risk — Human-Owned** | Line-by-line security audit; verify roles come only from PostgreSQL `user_profiles` |
| Workflow state transitions, row locking (`FOR UPDATE`), cancellation/attachment locks | **High-Risk — Human-Owned** | Verify atomic transactions, conditional updates, and durable history checks |
| Prisma schema & SQL migrations (`backend/prisma/migrations/`) | **High-Risk — Human-Owned** | Inspect every line of generated SQL; never edit already-applied migrations |
| Secrets, `.env*`, `config/env.ts`, `config/supabase.ts`, `errorHandler.ts` redaction | **Restricted** | Never paste real credentials/JWTs/DB URLs into prompts; audit every log/error path |
| Production DB commands (`prisma migrate deploy`, `seed:admin`, Supabase Dashboard/SQL) | **Prohibited for Agents** | Strictly manual, audited operator execution only |

### 4.2 Operational Guardrails When Using Copilot / Coding Agents
1. **No Secrets or PII in Prompts/Context:** Never paste `.env` contents, `SUPABASE_SERVICE_ROLE_KEY`, `DATABASE_URL` passwords, JWTs, or real user emails into Copilot Chat or issue prompts assigned to Copilot Coding Agent.
2. **Branch Isolation for Agent PRs:** Always constrain Copilot Coding Agent work to a dedicated branch/PR—never push unreviewed agent commits straight to `backend`, `testing`, or `main`.
3. **Explicit Scope & Constraints in Prompts:** Reference [`docs/SCRUM-195-architecture-boundaries.md`](./SCRUM-195-architecture-boundaries.md) and state explicit non-goals (e.g., no schema changes, no new dependencies, no changes to auth middleware) when assigning work to an agent.
4. **Never Trust Agent-Reported Verification:** Always re-run `npm --prefix backend run typecheck`, `npm --prefix backend run build`, and relevant Vitest suites locally (or in CI) and inspect actual outputs.
5. **No Silent Dependency Additions:** Reject any unrequested package added to `backend/package.json` or `package-lock.json` until verified as legitimate, actively maintained, and necessary (mitigates hallucinated/typosquatted packages).

---

## 5. Copilot-Generated-Code Verification & Security Checklist

Use this checklist on **every** backend PR containing Copilot-assisted or agent-generated code before approval/merge:

### Architecture & Code Structure ([SCRUM-195](./SCRUM-195-architecture-boundaries.md))
- [ ] **Layer separation:** Routes/controllers validate input with Zod and call module services; controllers do **not** import `prisma` directly.
- [ ] **No raw Prisma entities:** Every response uses explicit `select` projections (`*.select.ts`) and DTO mappers (`*.dto.ts`).
- [ ] **Build output intact:** `backend/tsconfig.json` `rootDir`/`outDir` unchanged so `npm run build` still emits `dist/server.js`.
- [ ] **Contract synced:** `shared/API_CONTRACT.md` and `shared/openapi.yaml` match any new/changed endpoints, parameters, or error codes.

### Authentication, Authorization & Privacy Boundaries
- [ ] **Server-side auth & RBAC:** Every protected route applies `authenticate` and appropriate role/ownership guards (`requireAdmin`, `requireRole`, `assertRequestReadAccess`, `assertAdminWorkflowAccess`).
- [ ] **Database-backed role truth:** Role checks read `req.userProfile.role` from PostgreSQL, never JWT `user_metadata` or client request bodies; `AccountStatus.SUSPENDED` remains blocked (`403 ACCOUNT_SUSPENDED`).
- [ ] **Technician reporter isolation:** No `requesterId`, `requester`, reporter `email`, reporter `displayName`, or `actorUserId`/`actor` is selected, returned, or searchable (no search-oracle leakage) on `TECHNICIAN` paths.
- [ ] **Reporting PII non-disclosure:** Aggregate/report endpoints (e.g., `/api/v1/admin/reports`) select only aggregate/reference fields and never expose requester identities, free-text notes, or attachment content.

### Input Validation, Concurrency & Data Integrity
- [ ] **Strict Zod validation:** All `req.params`, `req.query`, and `req.body` inputs are parsed with Zod schemas; invalid UUIDs, enum values (`PENDING`, `CLOSED`, `URGENT`), dates, or mismatched campus/block hierarchies return `400`.
- [ ] **Parameterized queries only:** No `$queryRawUnsafe`, `$executeRawUnsafe`, or string-interpolated SQL; any `$queryRaw` uses Prisma tagged template literals.
- [ ] **Row locking & durable locks preserved:** Workflow transitions and requester cancellation/attachment mutations retain `SELECT ... FOR UPDATE`, atomic transactions, and durable history lock checks.
- [ ] **Read-only endpoints stay read-only:** Reporting/GET endpoints execute zero Prisma write operations (`create`, `update`, `delete`, `upsert`).

### Attachments, Secrets & Security Headers
- [ ] **Private attachments enforced:** Zero `express.static` mounts, zero `getPublicUrl` calls, `sharp` decode/re-encode + EXIF stripping preserved, `Content-Disposition` (RFC 5987) and `Cache-Control: private, no-store` + `X-Content-Type-Options: nosniff` preserved.
- [ ] **No secret leakage:** Zero hardcoded secrets/tokens/keys in code or tests; error handling flows through `errorHandler` (`redactSensitiveErrorData`) and audit logs preserve secret redaction.
- [ ] **HTTP hardening preserved:** CORS allowlist (`env.CORS_ORIGIN`), security headers, JSON size limits, and route rate limiters in `backend/src/app.ts` are intact.

### Migrations, Dependencies & Test Evidence
- [ ] **Migration immutability:** No existing migration in `backend/prisma/migrations/` was modified; any new migration SQL was reviewed manually (see [SCRUM-61](./SCRUM-61-migration-provenance-backup-readiness.md)).
- [ ] **Dependencies verified:** No unapproved, misspelled, or unnecessary packages added to `package.json`.
- [ ] **Verification executed independently:** `typecheck`, `build`, and relevant Vitest suites ran and passed after the final commit.

---

## 6. Verification Evidence (Read-Only Repo & Local Test Run)

### 6.1 Observed Git & Repository Checks
- **Remote branches (`git branch -r`):**
  ```text
  origin/HEAD -> origin/main
  origin/SCRUM-27-request-submission
  origin/backend
  origin/feature/backend
  origin/feature/frontend
  origin/frontend
  origin/integrate/frontend-into-testing
  origin/main
  origin/phase0-remediation
  origin/testing
  ```
- **Recent integration PR merges on `origin/testing` (`git log --oneline -n 6 origin/testing`):**
  ```text
  50735bd Merge pull request #33 from nexora-CampuFix/backend
  c61b841 feat(backend): add read-only admin maintenance reports endpoint
  490332a Merge pull request #32 from nexora-CampuFix/frontend
  0c05662 implemented full technician interface and administrative account and user management
  0512586 Merge pull request #31 from nexora-CampuFix/backend
  0180f06 feat(backend): support requestNumber search, priority sorting, and multi-status filter
  ```
- **Repository `.github/` check (`Test-Path .github`):** `False` (confirmed no repo-level CI/Copilot settings exist or were modified).

### 6.2 Observed Local Verification Suite Output
**Commands executed:**
```bash
npm --prefix backend run typecheck
npm --prefix backend run build
npm --prefix backend exec vitest run tests/*.isolated.test.ts
```

**Observed results:**
```text
> backend@1.0.0 typecheck
> tsc --noEmit && tsc -p prisma/tsconfig.json && tsc -p tests/tsconfig.json

> backend@1.0.0 build
> tsc

 ✓ tests/request-attachments.isolated.test.ts (23 tests)
 ✓ tests/google-sync.isolated.test.ts (9 tests)
 ✓ tests/request-cancellation.isolated.test.ts (17 tests)
 ✓ tests/admin-reports.isolated.test.ts (10 tests)
 ✓ tests/request-queue-filters.isolated.test.ts (15 tests)
 ✓ tests/admin-dashboard.isolated.test.ts (5 tests)
 ✓ tests/technician-progress.isolated.test.ts (8 tests)
 ✓ tests/request-contract.isolated.test.ts (6 tests)
 ✓ tests/admin-bootstrap.isolated.test.ts (4 tests)

 Test Files  9 passed (9)
      Tests  97 passed (97)
```

---

## 7. Acceptance Criteria / Completion Checklist
- [x] Reviewed existing Git branching, PR, review, and local verification workflow from live repo history.
- [x] Defined safe GitHub Copilot / AI coding agent usage policies and CampuFix-specific security verification checklist.
- [x] Published operational instructions in `docs/SCRUM-196-git-workflow-and-copilot-agent-guide.md` and indexed in [`docs/README.md`](./README.md).
- [x] Attached factual repository and verification command evidence.
- [x] Confirmed zero GitHub/project settings, backend production code, or architecture changes.
- [ ] Peer review obtained on PR into `testing` (pending PR review).
