# CampuFix — Phase 0 PO review handoff

Branch: `phase0-remediation`, based on `backend` at `d63fdcd1fa548b84ac6d7ea889c96cf1b575b134`.

## Completed repository-only remediation

- Ambiguous email-based profile relinking now fails closed without overwriting Auth IDs.
- New request validation requires building and frozen title/description lengths; priority defaults to MEDIUM.
- Request cancellation is restricted to SUBMITTED/UNDER_REVIEW; rejection to UNDER_REVIEW.
- Existing lifecycle transitions use conditional updates, returning 409 on a stale status; transactional status/assignment history is preserved.
- Removed active close and reassign API routes and frontend actions, URGENT options, and CLOSED status controls. Historical PostgreSQL enum values and closed_at evidence remain untouched.
- Added a durable bootstrap-state model, unapplied additive migration and fail-closed CLI flow. No production Admin has been created.
- Added isolated GitHub Actions checks and database-independent regression tests.

## Verification commands (GitHub Actions, no production secrets)

Backend:
```sh
cd backend
npm ci
npx prisma generate
npm run typecheck
npm run build
npx vitest run tests/beta-request-validation.test.ts tests/beta-identity-binding.test.ts tests/beta-workflow-guards.test.ts tests/beta-stale-lifecycle.test.ts tests/beta-default-priority.test.ts
```

Frontend:
```sh
cd frontend
npm ci
npm run typecheck
npm run build
```

The repository CI workflow executes these commands; check the workflow run corresponding to the final commit, not a previous successful run. All Supabase-dependent legacy integration tests are excluded from this no-database verification and must be rewritten and executed against isolated disposable infrastructure before merge.

## Mandatory outstanding gates before production or migration authorization

1. **Migration integrity:** recover and independently verify original applied invitations SQL; live checksum mismatch is unresolved.
2. **Recoverability:** verify available Supabase backup coverage and complete a real isolated restore; none has been verified.
3. **Identity:** reconcile two unmatched profiles and three combined-role profiles using trusted evidence; do not infer or automatically relink.
4. **Bootstrap:** approve privileged recovery process and test partial-failure handling on isolated database/Auth; migration unapplied.
5. **Lifecycle:** add durable permanent requester lock, transactional priority history and in-app notifications, request numbers, and attachment metadata/count serialization; these remain missing.
6. **Roles:** migrate STUDENT_STAFF safely to separate STUDENT and STAFF without guessing historical classifications.
7. **Data:** reconcile eight approved categories, legacy null priority/building and current reference hierarchy without rewriting history.
8. **Security:** verify effective deployed database role, BYPASSRLS, privileged function/grants and private Storage access design.
9. **Testing:** update legacy integration suites (CLOSED, URGENT, reassignment) and execute against isolated fixtures. Confirm frontend/backend full workflow acceptance.

## Gate verdict

- Gate 0A migration/recovery: **BLOCKED**
- Gate 0B identity/bootstrap: **CONDITIONAL**, requires isolated tests and identity evidence
- Gate 0C legacy/reference data: **CONDITIONAL**
- Gate 0D runtime security/lifecycle: **CONDITIONAL**

**PHASE 0 NOT CLOSED.** Branch is for review only. No production deployment, migration, merge or implementation authorization is implied.
