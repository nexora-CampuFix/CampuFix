# P02 — Supabase and Database

## Goal

Connect the backend to Supabase PostgreSQL and establish Prisma migrations.

## Tasks

- Create/configure the Supabase project.
- Configure PostgreSQL connection strings.
- Install and configure Prisma.
- Define the initial database schema.
- Configure migration workflow.
- Add a database connection check.
- Add a development database seed structure if needed.
- Document environment variables.

## Important

Prisma is the schema and migration owner.

Do not create a competing migration system.

Verify the current Supabase connection method and Prisma compatibility.

Consider IPv4/IPv6 requirements and Supabase pooler modes.

Do not expose database credentials to the frontend.

## Testing

- Connect to the database.
- Run migrations.
- Verify tables and relations.
- Perform a test query.
- Verify invalid database configuration fails safely.
- Confirm secrets are not logged.

## Acceptance Criteria

- Backend connects to PostgreSQL.
- Prisma client works.
- Migrations are reproducible.
- Initial schema exists.
- Database credentials remain server-side.
