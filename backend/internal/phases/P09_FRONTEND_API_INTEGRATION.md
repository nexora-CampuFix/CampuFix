# P09 — Frontend API Integration

## Goal

Complete the real frontend integration with authentication and backend APIs.

The frontend already exists from P01 and should have been expanded
throughout earlier phases.

## Tasks

- Connect registration and login screens.
- Connect session restoration.
- Connect request submission forms.
- Connect own-request list and details.
- Connect admin request management.
- Connect technician assigned-request screens.
- Connect priority and assignment actions.
- Connect workflow actions.
- Add loading states.
- Add empty states.
- Add error messages.
- Add form validation feedback.
- Remove temporary mock data from real application flows.

## Role-Based UI

STUDENT_STAFF:
- Submit request.
- View own requests.
- View status.
- Cancel eligible request.

ADMIN:
- Review requests.
- Approve/reject.
- Set priority.
- Assign/reassign technicians.
- View reporter identity.
- Close resolved requests.
- Manage reference data.

TECHNICIAN:
- View assigned requests.
- Start work.
- Add resolution notes.
- Mark work as resolved.
- Never display reporter identity.

## Important

Frontend route guards and hidden buttons are not security controls.

Backend authorization remains authoritative.

## Testing

Test each role in a real browser session.

Verify actual API calls.

Verify forms and validation.

Verify refresh/session behavior.

Verify error and loading states.

Verify technician screens never receive or display reporter identity.

## Acceptance Criteria

- All main user workflows are connected to real APIs.
- Role-specific screens work.
- Real data persists.
- Mock behavior is not used as real authorization.
- Error handling is usable.
