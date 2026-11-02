# P06 — Reference Data

## Goal

Implement campus, location, and maintenance category data.

## Initial Campuses

1. Engineering Faculty Campus
​2. Main Campus

Do not invent blocks, floors, rooms, or building names.

## Location Hierarchy

Campus → Block → Floor → Room/Classroom

All lower levels must be optional where appropriate.

Support common areas such as:
- Corridors.
- Toilets.
- Outdoor areas.
- Shared spaces.

Do not force users to select a classroom for every issue.

## Tasks

- Implement campus database operations.
- Seed the two initial campuses.
- Implement block management.
- Implement floor management.
- Implement room management.
- Implement category management.
- Implement admin-only reference data endpoints.
- Implement frontend reference data selection where useful.

## Validation

Ensure selected block belongs to selected campus.

Ensure selected floor belongs to selected block.

Ensure selected room belongs to selected floor.

Reject inconsistent location combinations.

## Testing

- Verify initial campuses.
- Create and update reference data as admin.
- Verify non-admin users cannot manage reference data.
- Test invalid parent-child relationships.
- Test requests with no room.
- Test common-area locations.

## Acceptance Criteria

- Two initial campuses exist.
- Location hierarchy works.
- Optional location levels work.
- Categories can be managed by admins.
- Invalid location combinations are rejected.
