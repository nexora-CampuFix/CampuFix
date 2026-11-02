# P08 — Request Workflow

## Goal

Implement the complete administrative and technician workflow.

## Lifecycle

Submitted
→ Under Review
→ Approved
→ Assigned
→ In Progress
→ Resolved
→ Closed

Additional outcomes:
- Rejected
- Cancelled

## Tasks

### Admin
- Move Submitted to Under Review.
- Approve requests.
- Reject requests.
- Set priority.
- Assign one technician.
- Reassign technician.
- Verify resolved work.
- Close resolved requests.

### Technician
- View assigned requests.
- Move assigned requests to In Progress.
- Record resolution notes.
- Mark work as Resolved.

### Student/Staff
- View own request status.
- Cancel eligible requests before work starts.

## Priority

- LOW
- MEDIUM
- HIGH
- URGENT

Admin assigns priority manually.

## Workflow Rules

- Validate every transition in backend services.
- Do not trust requested status values from the frontend.
- Only an admin may approve or reject.
- Only an admin may assign or reassign.
- Only the assigned technician may process the request.
- Only the assigned technician may resolve the work.
- Only an admin may close resolved work.
- Resolved is not Closed.
- Preserve status history.
- Preserve assignment history.

## Testing

Test every valid transition.

Test invalid transitions.

Test unauthorized transitions for every role.

Test reassignment history.

Test resolution notes.

Test that resolved requests cannot be closed by technicians.

Test that only admins can close requests.

## Acceptance Criteria

- Workflow functions correctly.
- Invalid transitions are rejected.
- Assignment rules work.
- Resolution notes persist.
- History is preserved.
- Admin verification and closure work.
