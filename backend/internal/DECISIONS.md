# CampuFix — Confirmed Decisions

This document records agreed decisions.

Do not change them without explicit approval.

## Product

- CampuFix is a campus maintenance management MVP.
- Students and staff share one role.
- The application has three roles: STUDENT_STAFF, ADMIN, TECHNICIAN.
- The first version is a modular monolith.
- No AI features are included.

## Accounts

- Student/staff self-registration is public.
- Personal email addresses are allowed.
- No university email-domain restriction initially.
- One account per email.
- Public signup always creates STUDENT_STAFF.
- No public role selector.
- Admin accounts are controlled.
- First admin is created through a secure seed command.
- Technicians are invited by administrators.
- No phone number is collected.

## Email

- Use a free SMTP option if feasible.
- Do not introduce a paid email dependency without approval.
- If a suitable free SMTP setup is unavailable, defer email verification
  while keeping the architecture compatible.
- Password recovery depends on the approved email setup.

## Campus

Exactly two initial campuses:
1. Engineering Faculty Campus
​2. Main Campus

Location hierarchy:
Campus → Block → Floor → Room/Classroom

Location details are optional where appropriate.

Do not invent real campus building names.

## Maintenance Requests

Fields:
- Title
- Description
- Category
- Campus
- Optional location details

No file uploads in MVP.

## Privacy

- Requests are not anonymous.
- Each request is linked to its submitter.
- Admin can see reporter identity.
- Technician cannot see reporter identity.
- Students/staff can only see their own requests.
- Privacy is enforced by backend authorization and DTOs.

## Workflow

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

Resolved requires administrator verification before closure.

## Priority

- LOW
- MEDIUM
- HIGH
- URGENT

Priority is manually assigned by administrators.

## Technology

- React + TypeScript + Vite.
- Tailwind CSS.
- React Router.
- Node.js + Express + TypeScript.
- Supabase Auth.
- Supabase PostgreSQL.
- Prisma.
- Zod.
- Vitest + Supertest.

## Frontend

- Frontend begins in P01.
- Basic mock interface is allowed during early development.
- Mock mode must not be confused with real authorization.
- Frontend is progressively connected to real APIs.

## Excluded

- AI
- File/image uploads
- General notifications
- Analytics dashboards
- Duplicate detection
- QR reporting
- Preventive maintenance
- Comments/chat
- Phone numbers
