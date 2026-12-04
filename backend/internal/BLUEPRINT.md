# CampuFix — Product Blueprint

## 1. Product Overview

CampuFix is a university campus maintenance management system.

Its purpose is to provide a structured process for reporting, reviewing,
assigning, resolving, and closing maintenance problems.

The MVP focuses on the core maintenance lifecycle.

## 2. User Roles

### STUDENT_STAFF

Students and staff share one application role.

Permissions:
- Register an account.
- Log in and log out.
- Submit maintenance requests.
- View their own requests.
- View the status of their own requests.
- Cancel eligible requests before work begins.

They cannot:
- View other users' requests.
- Assign technicians.
- Change priorities.
- Approve or reject requests.
- Close requests.

### ADMIN

Permissions:
- View all maintenance requests.
- Review submitted requests.
- Approve or reject requests.
- Set request priority.
- Assign technicians.
- Reassign technicians.
- View reporter identity.
- Verify resolved work.
- Close requests.
- Manage users and technicians.
- Manage campus location reference data.
- Manage maintenance categories.
- Review status and assignment history.

### TECHNICIAN

Permissions:
- View requests assigned to them.
- View the maintenance information required to perform work.
- Move assigned requests to In Progress.
- Mark work as Resolved.
- Add resolution notes.
- View their own assignment information.

Technicians must not receive:
- Reporter name.
- Reporter email.
- Reporter account ID.
- Requester user ID.
- Any equivalent reporter identity information.

## 3. Account Registration and Creation

### Student/Staff

- Public self-registration.
- Email and password.
- One account per email.
- Personal email addresses are allowed initially.
- No university email-domain restriction.
- Public signup always creates STUDENT_STAFF.
- Users cannot select their role.

### Administrator

- No public administrator registration.
- First administrator is created through a secure backend seed command.
- Further administrator account creation is controlled.

### Technician

- Created through an administrator invitation.
- The technician receives an invitation flow and sets their own password.

## 4. Authentication

Use Supabase Auth for:
- Registration.
- Login.
- Session management.
- Email verification where configured.
- Password recovery where supported.

The Express backend verifies the Supabase access token and retrieves
the trusted CampuFix application role.

Supabase authentication does not itself determine CampuFix permissions.

## 5. Maintenance Request Fields

A maintenance request contains:

- Title
- Description
- Category
- Campus
- Optional block
- Optional floor
- Optional room/classroom
- Optional additional location details
- Submitter relationship
- Status
- Priority
- Assigned technician, when assigned
- Created and updated timestamps

No phone number is collected.

## 6. Campuses

The MVP starts with exactly two campuses:

1. Engineering Faculty Campus
​2. Main Campus

Location hierarchy:

Campus → Block → Floor → Room/Classroom

Location details are optional where appropriate.

Common areas such as corridors, toilets, outdoor areas, and shared spaces
must be supported.

Do not invent actual building, block, floor, or room names. These must be
provided by the project owner or managed through reference data.

## 7. Request Lifecycle

Normal lifecycle:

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

### Workflow Rules

1. A student/staff user submits a request.
​2. The request starts as Submitted.
3. An administrator reviews it.
4. The administrator approves or rejects it.
5. The administrator sets its priority.
6. The administrator assigns one technician.
7. The assigned technician starts the work.
8. The technician records resolution notes and marks the request Resolved.
9. The administrator verifies the work and closes the request.

Resolved does not automatically mean Closed.

The backend must validate every transition.

## 8. Priority

Priority values:

- LOW
- MEDIUM
- HIGH
- URGENT

Priority is manually assigned by an administrator.

No automated priority scoring or AI is included.

## 9. Cancellation

The request owner may cancel their own request before work starts,
subject to backend-defined eligible states.

Users cannot cancel requests belonging to other users.

## 10. Identity and Privacy

Every request is linked to its authenticated submitter.

Requests are not anonymous.

Administrators can see reporter identity.

Technicians cannot see reporter identity.

Students/staff can only access their own requests.

These restrictions must be enforced by backend authorization and
role-specific response DTOs, not merely by hiding frontend elements.

## 11. History

Maintain:
- Status history.
- Assignment history.

Record relevant actor, previous value, new value, and timestamp.

Resolution notes are included.

General comments and chat are excluded.

## 12. Explicitly Excluded Features

The MVP does not include:

- AI features.
- Image or file uploads.
- General in-app notifications.
- Push notifications.
- SMS notifications.
- General email notifications.
- Analytics dashboards.
- Duplicate detection.
- QR reporting.
- Preventive maintenance.
- Comments or chat.
- Phone number collection.
- Unrelated university portal functionality.

Account lifecycle emails such as verification, recovery, and invitations
are separate from general notifications.

## 13. Frontend

React, TypeScript, Vite, Tailwind CSS, and React Router.

A basic frontend starts during the first implementation phase.

The frontend grows alongside backend development.

Mock data may be used temporarily, but mock mode must be clearly separated
from real authentication and API mode.

A frontend role selector is not authorization.

## 14. MVP Acceptance

The MVP is functionally acceptable when:

- Students/staff can register and log in.
- Users can submit and view their own requests.
- Administrators can review and manage requests.
- Administrators can assign technicians.
- Technicians can process assigned requests.
- Technicians cannot access reporter identity.
- Administrators can verify and close resolved work.
- Workflow history is preserved.
- Invalid transitions and unauthorized access are rejected.
- The complete workflow can be demonstrated locally.
