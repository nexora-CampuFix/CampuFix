# P04 — Email and Account Lifecycle

## Goal

Implement the approved account lifecycle features and initial administrator
creation.

## Email Decision

Use a free SMTP provider if feasible.

Do not introduce a paid dependency without explicit approval.

Supabase default SMTP is not suitable for unrestricted public signup email.

Verify the current provider limits, domain requirements, and terms before use.

If a suitable free setup is unavailable:
- Keep the application compatible with email verification.
- Document the limitation.
- Defer actual verification rather than silently adding a paid service.

## Tasks

- Configure approved SMTP if available.
- Configure email verification.
- Implement supported password recovery.
- Implement technician invitation flow.
- Implement secure invitation token handling.
- Create a secure initial administrator seed command.
- Prevent public privileged account creation.

## Administrator Seed

The seed command must:
- Run only in a trusted backend environment.
- Require secure configuration.
- Avoid hardcoded passwords.
- Avoid printing secrets.
- Avoid accidentally creating duplicate administrators.
- Be documented.

## Technician Invitation

- Admin initiates invitation.
- Invitation is linked to a technician account creation flow.
- Invitee sets their own password.
- Invitation tokens must be validated and expire.
- Only authorized admins can initiate invitations.

## Testing

- Test verification if configured.
- Test recovery if configured.
- Test expired invitation.
- Test invalid invitation.
- Test unauthorized invitation creation.
- Test administrator seed behavior.

## Acceptance Criteria

- Approved account lifecycle works.
- Privileged accounts cannot be publicly registered.
- First admin can be securely seeded.
- Technician invitation is controlled.
- Email limitations are documented.
