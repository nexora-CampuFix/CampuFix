# P07 — Maintenance Requests

## Goal

Implement the core maintenance request creation and retrieval features.

## Request Fields

- Title
- Description
- Category
- Campus
- Optional block
- Optional floor
- Optional room
- Optional additional location details

The authenticated user is the requester.

Never accept requester identity as trusted browser input.

## Tasks

- Create request validation schemas.
- Implement request creation.
- Implement student/staff own-request listing.
- Implement request detail retrieval.
- Implement admin request listing.
- Implement filtering and pagination.
- Implement eligible request cancellation.
- Create initial Submitted status history record.

## Authorization

STUDENT_STAFF:
- Create requests.
- View own requests.
- Cancel own eligible requests.

ADMIN:
- View all requests.

TECHNICIAN:
- Only assigned requests, with technician-safe DTOs.

## Testing

- Submit a valid request.
- Reject missing title or description.
- Reject invalid category.
- Reject invalid campus/location combinations.
- Verify requester is derived from authentication.
- Verify users cannot view another user's request.
- Verify admin can view all requests.
- Verify technician cannot view unassigned requests.
- Verify cancellation eligibility.

## Acceptance Criteria

- Request creation works.
- Requests persist correctly.
- Ownership is enforced.
- Filtering and pagination work.
- Cancellation is restricted correctly.
- Initial history is recorded.
