# CampuFix Frontend

The frontend is a React and TypeScript application built with Vite. Its source
is organized by feature under `src/features/`, reusable UI is in
`src/components/`, and shared browser integrations are in `src/lib/`.

## Requirements

- Node.js `22.12` or newer (or another supported Node.js LTS release meeting
  Vite's minimum of `20.19` or `22.12`).
- npm `9` or newer to work with the npm lockfile version 3.

The repository root README documents the full setup and backend configuration.

## Install

From the repository root, install the exact frontend dependencies from the
committed lockfile:

```bash
npm --prefix frontend ci
```

`npm ci` does not update the lockfile. If `frontend/package-lock.json` is
missing, run `npm --prefix frontend install` to generate it. If `npm ci`
reports that the package manifest and lockfile are out of sync, run
`npm --prefix frontend install`, review the resulting lockfile changes, and
commit the manifest and lockfile together.

## Configure environment

Copy `frontend/.env.example` to `frontend/.env` and set your project values:

```bash
copy frontend\.env.example frontend\.env
```

On macOS or Linux:

```bash
cp frontend/.env.example frontend/.env
```

The frontend uses these variables:

| Variable | Purpose |
|---|---|
| `VITE_SUPABASE_URL` | Supabase project URL used by the existing Supabase Auth client. |
| `VITE_SUPABASE_ANON_KEY` | Browser-safe Supabase anon/publishable key. Never use a service-role key here. |
| `VITE_API_BASE_URL` | Backend base URL. During development, Vite proxies `/api` requests to this URL; the default is `http://localhost:5000`. Production deployments use it directly for API requests. Do not add an `/api` suffix. |

`VITE_` variables are included in browser code. Do not put passwords, service
role keys, private keys, or other server secrets in the frontend environment.
For deployment, set `VITE_API_BASE_URL` to the deployed CampuFix backend base
URL and supply the correct Supabase public configuration for that environment.

Root `.gitignore` ignores `.env` and `.env.*` files and explicitly allows
`.env.example`, so local configuration should remain untracked.

## Run commands

Run all commands below from the repository root:

| Command | Description |
|---|---|
| `npm --prefix frontend run dev` | Starts Vite with hot reload. Open the URL printed in the terminal, normally `http://localhost:5173`. |
| `npm --prefix frontend run lint` | Runs ESLint over the frontend source. |
| `npm --prefix frontend run build` | Runs the TypeScript build and creates optimized output in `frontend/dist/`. |
| `npm --prefix frontend run preview` | Serves the latest production build locally, normally at `http://localhost:4173`. Run the build first. |

The development server proxies API requests to the backend configured by
`VITE_API_BASE_URL` (or `http://localhost:5000` when unset). Start the backend
separately for authenticated/API-backed functionality.

## Authentication and profile

Supabase Auth handles frontend sessions. Protected `/app` and `/profile`
routes use the authenticated CampuFix profile returned by the backend. The
profile screen loads the current user through `GET /api/v1/users/me` and
updates the display name through `PATCH /api/v1/users/me`; email and role are
read-only.
