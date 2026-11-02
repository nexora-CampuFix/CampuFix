# P03 — Authentication Foundation

## Goal

Implement Supabase Auth and authenticated backend requests.

## Tasks

- Configure Supabase Auth in the frontend.
- Implement registration.
- Implement login.
- Implement logout.
- Restore sessions after page refresh.
- Add protected frontend routes.
- Implement backend access-token verification.
- Retrieve the trusted application profile.
- Add authentication middleware.
- Create user profiles linked to Supabase Auth users.

## Registration Rules

Public registration always creates STUDENT_STAFF.

Do not accept ADMIN or TECHNICIAN from the browser.

Do not trust user-editable Supabase metadata for application roles.

## Backend

Verify access tokens using supported Supabase tooling.

Do not implement JWT cryptography manually.

Return a consistent unauthorized response for invalid or missing tokens.

## Testing

- Register a student/staff account.
- Log in.
- Log out.
- Refresh and restore the session.
- Call a protected endpoint with a valid token.
- Call it without a token.
- Call it with an invalid token.
- Attempt to submit a privileged role during registration.

## Acceptance Criteria

- Student/staff registration works.
- Login and logout work.
- Session restoration works.
- Backend verifies access tokens.
- Public signup cannot create privileged accounts.
