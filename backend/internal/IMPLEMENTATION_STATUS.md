# CampuFix — Implementation Status

## Current Project Status

Status: IN PROGRESS

Current phase: P07 — Maintenance Requests

Last completed phase: P06 — Reference Data

Last verified commit: Pending

## Phase Tracking

| Phase | Name | Status |
|---|---|---|
| P01 | Project Foundation | COMPLETE |
| P02 | Supabase and Database | COMPLETE |
| P03 | Authentication Foundation | COMPLETE |
| P04 | Email and Account Lifecycle | COMPLETE |
| P05 | Authorization and Security | COMPLETE |
| P06 | Reference Data | COMPLETE |
| P07 | Maintenance Requests | NOT STARTED |
| P08 | Request Workflow | NOT STARTED |
| P09 | Frontend API Integration | NOT STARTED |
| P10 | End-to-End Verification | NOT STARTED |

Allowed statuses:
- NOT STARTED
- IN PROGRESS
- BLOCKED
- COMPLETE

## Completion Rules

A phase is COMPLETE only after its acceptance criteria are met.

Compilation alone is not sufficient.

Record actual test results, including manual functional tests.

## Latest Checkpoint

Date: 2026-11-04
Current phase: P07 — Maintenance Requests (NOT STARTED)
Last completed phase: P06 — Reference Data
Commit: Pending
Implemented (P06):
- Reference data database seed & idempotent bootstrap (`backend/prisma/seed.ts` and `ensureInitialReferenceData` in `backend/src/modules/reference-data/reference-data.service.ts`):
  - Seeds the two agreed initial campuses (`Engineering Faculty Campus` (`ENG`) and `Main Campus` (`MAIN`)) and 5 initial maintenance categories (`Electrical`, `Plumbing`, `HVAC`, `Furniture & Fixtures`, `General Maintenance`).
  - Removed invented placeholder blocks/floors/rooms from the database seed in compliance with `P06_REFERENCE_DATA.md`, `BLUEPRINT.md`, and `DECISIONS.md`.
- Reference data module (`backend/src/modules/reference-data/`):
  - Explicit Prisma `select` definitions and DTO mappers (`toCampusDto`, `toBlockDto`, `toFloorDto`, `toRoomDto`, `toMaintenanceCategoryDto`).
  - Zod validation schemas (`reference-data.schema.ts`) for all path params, query params (`includeInactive`), and request bodies.
  - Campus operations & endpoints: `GET /api/v1/campuses`, `GET /api/v1/campuses/:campusId`, `POST /api/v1/campuses` (`ADMIN`), `PATCH /api/v1/campuses/:campusId` (`ADMIN`).
  - Block operations & endpoints (`Campus → Block`): `GET /api/v1/campuses/:campusId/blocks`, `POST /api/v1/campuses/:campusId/blocks` (`ADMIN`), `PATCH /api/v1/blocks/:blockId` (`ADMIN`, plus nested `/api/v1/campuses/:campusId/blocks/:blockId`).
  - Floor operations & endpoints (`Block → Floor`): `GET /api/v1/blocks/:blockId/floors`, `POST /api/v1/blocks/:blockId/floors` (`ADMIN`), `PATCH /api/v1/floors/:floorId` (`ADMIN`, plus nested `/api/v1/blocks/:blockId/floors/:floorId`).
  - Room operations & endpoints (`Floor → Room/Classroom`): `GET /api/v1/floors/:floorId/rooms`, `POST /api/v1/floors/:floorId/rooms` (`ADMIN`), `PATCH /api/v1/rooms/:roomId` (`ADMIN`, plus nested `/api/v1/floors/:floorId/rooms/:roomId`).
  - Maintenance category operations & endpoints: `GET /api/v1/categories`, `GET /api/v1/categories/:categoryId`, `POST /api/v1/categories` (`ADMIN`), `PATCH /api/v1/categories/:categoryId` (`ADMIN`).
  - Location hierarchy validation (`validateLocationHierarchy` and `POST /api/v1/locations/validate`):
    - Enforces `Campus → Block → Floor → Room` parent-child ownership (`block.campusId === campusId`, `floor.blockId === blockId`, `room.floorId === floorId`).
    - Rejects skipped parent levels (`floorId` without `blockId`; `roomId` without `floorId` and `blockId`), inactive reference items, and mismatched parent-child combinations with `400 INVALID_LOCATION_HIERARCHY`.
    - Supports optional lower levels (`blockId`, `floorId`, `roomId` all nullable/optional) and common-area locations (corridors, toilets, outdoor areas, shared spaces) via `additionalLocationDetails`.
  - Records audit log entries (`CAMPUS_CREATED`, `CAMPUS_UPDATED`, `BLOCK_CREATED`, `BLOCK_UPDATED`, `FLOOR_CREATED`, `FLOOR_UPDATED`, `ROOM_CREATED`, `ROOM_UPDATED`, `CATEGORY_CREATED`, `CATEGORY_UPDATED`).
- Frontend reference data integration (`frontend/src/types/reference-data.ts`, `frontend/src/lib/api.ts`, `frontend/src/features/reference-data/LocationSelector.tsx`, `frontend/src/pages/ReferenceDataPage.tsx`):
  - Reusable cascading `LocationSelector` component that automatically resets child levels when parent selections change, supports optional levels and common-area details, and integrates with `/reference-data` page and admin reference data management controls.
- Updated documentation: `shared/API_CONTRACT.md`, `shared/openapi.yaml`, `backend/internal/ARCHITECTURE.md`, `backend/internal/IMPLEMENTATION_STATUS.md`.

Automated tests:
- Backend Vitest: 56/56 passing across 6 test files (`app.test.ts`, `database.test.ts`, `auth.test.ts`, `lifecycle.test.ts`, `authorization.test.ts`, and new `reference-data.test.ts`).
- Backend `npm --prefix backend run prisma:seed`, `npm --prefix backend run typecheck`, and `npm --prefix backend run build`: passed.
- Frontend `npm --prefix frontend run build`: passed.

Manual & functional verification:
- Executed `prisma db seed` against live Supabase PostgreSQL and verified the two initial campuses (`Engineering Faculty Campus` (`ENG`) and `Main Campus` (`MAIN`)) and 5 maintenance categories exist without invented blocks/floors/rooms.
- Verified full admin creation and updating of campuses, blocks, floors, rooms, and categories, including active/inactive toggling and duplicate detection (`409`).
- Verified location hierarchy validation for campus-only outdoor areas, campus+block shared spaces, campus+block+floor common areas (corridors, toilets) with `roomId: null`, and full classroom selections, as well as rejection of cross-campus blocks, cross-block floors, cross-floor rooms, and skipped hierarchy levels (`400 INVALID_LOCATION_HIERARCHY`).
- Verified requests with no room (`roomId: null`) and common-area locations persist and serialize properly across `STUDENT_STAFF`, `TECHNICIAN` (with zero reporter identity leakage), and `ADMIN` views.

Security checks:
- Unauthenticated access to reference data endpoints is rejected with `401 UNAUTHORIZED`.
- `STUDENT_STAFF` and `TECHNICIAN` are rejected with `403 FORBIDDEN` on all reference data create/update endpoints (`POST`/`PATCH` on campuses, blocks, floors, rooms, categories).
- Non-admin users only receive active reference data (`isActive: true`), even if `?includeInactive=true` is passed in the query string.
- Technician responses for common-area and roomless requests omit all reporter identity fields.

Known issues / limitations:
- SMTP and Supabase redirect URL notes from P04 remain unchanged (Gmail free tier ~500/day limit; `EMAIL_VERIFICATION_REQUIRED=false` by default per DECISIONS.md).
- Request creation and cancellation endpoints (P07), workflow transition endpoints (P08), and full frontend workflow integration (P09) are slated for upcoming phases.
- `npm audit` reports 4 high-severity advisories in existing dependencies (not investigated).

Next action: P07 — Maintenance Requests.
