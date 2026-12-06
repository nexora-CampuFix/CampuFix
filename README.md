# CampuFix

**Campus Maintenance Management System**

CampuFix is a university campus maintenance management system designed to organize maintenance requests, improve communication between students and maintenance staff, and simplify maintenance operations.

## Project Structure

```text
CampuFix/
├── frontend/       # React + TypeScript + Vite
├── backend/        # Node.js + Express + TypeScript
├── .gitignore
└── README.md
```

## Technologies

- Frontend: React, TypeScript, Vite
- Backend: Node.js, Express, TypeScript
- Database & Backend Services: Supabase
- Version Control: Git & GitHub
- Code Editor: Visual Studio Code

## Requirements

Install the following before starting:

- Node.js `22.12` or newer (or another supported Node.js LTS release meeting
  Vite's minimum of `20.19` or `22.12`).
- npm `9` or newer. The frontend lockfile uses lockfile version 3; using the
  npm version bundled with your Node.js installation is recommended.
- Git
- Visual Studio Code

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/ravenc3/CampuFix.git
cd CampuFix
```

### 2. Configure the frontend

The frontend reads its environment file from `frontend/`. Copy the example:

```bash
copy frontend\.env.example frontend\.env
```

On macOS or Linux, use:

```bash
cp frontend/.env.example frontend/.env
```

Set the Supabase project URL and browser-safe anon/publishable key. Never put a
Supabase service-role key, private key, or other server secret in the frontend.
For local development, `VITE_API_BASE_URL` defaults to `http://localhost:5000`,
the backend URL used by the Vite `/api` proxy. For a deployed frontend, set
`VITE_API_BASE_URL` to the deployed backend base URL without an `/api` suffix.
See [frontend/.env.example](./frontend/.env.example) for the variables and
[frontend/README.md](./frontend/README.md) for details.

### 3. Install dependencies

Install the frontend dependencies from the repository root:

```bash
npm --prefix frontend ci
```

`npm ci` installs the exact versions recorded in `frontend/package-lock.json`
and does not update the lockfile. If the lockfile is missing, use
`npm --prefix frontend install` to create one and commit it. If `npm ci`
reports that `package.json` and the lockfile are out of sync, run
`npm --prefix frontend install`, review the lockfile changes, and commit the
updated manifest and lockfile together.

Install backend dependencies separately when working on the backend:

```bash
npm --prefix backend install
```

Configure backend environment variables separately using
`backend/.env.example`. The frontend commands below do not start the backend.

### 4. Run frontend commands

Run these commands from the repository root:

| Command | What it does |
|---|---|
| `npm --prefix frontend run dev` | Starts Vite's development server with hot reload. Open the URL printed in the terminal (normally `http://localhost:5173`). |
| `npm --prefix frontend run lint` | Checks frontend source with ESLint. |
| `npm --prefix frontend run build` | Runs the TypeScript project build and creates optimized files in `frontend/dist/`. |
| `npm --prefix frontend run preview` | Serves the built frontend locally for a production-build check (normally `http://localhost:4173`). Run the build first. |

The frontend Vite development server proxies `/api` requests to the backend
URL configured by `VITE_API_BASE_URL` (default `http://localhost:5000`).

**Keep `.env` files private.** Root `.gitignore` excludes `.env` and `.env.*`
while allowing `.env.example` to be committed. Frontend `VITE_` variables are
embedded in the browser bundle, so only public configuration and publishable
keys belong there.

## Team Workflow

- Pull the latest changes before starting work.
- Work on your assigned tasks.
- Commit changes with clear messages.
- Push your changes to GitHub.
- Coordinate with the team before modifying shared components or configurations.

## Project Team

| Member | Responsibility |
|---|---|
| Mustafa | Product Owner |
| Mesa | Frontend Developer |
| Temim | Backend Developer |
| Melek | Tester |

## Project Status

Initial development environment established.

---

**CampuFix — Campus Maintenance Management System**