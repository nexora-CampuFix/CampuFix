# CampuFix

**Campus Maintenance Management System**

CampuFix is a university campus maintenance management system designed to organize maintenance requests, improve communication between students and maintenance staff, and simplify maintenance operations.

## Project Structure

```text
CampuFix/
├── frontend/       # React + TypeScript + Vite + Tailwind CSS + React Router
├── backend/        # Node.js + Express + TypeScript + Zod + Vitest
├── shared/         # API contracts, OpenAPI specs, documentation
├── .gitignore
└── README.md
```

## Technologies

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7
- **Backend**: Node.js, Express, TypeScript, Prisma ORM, Zod, Vitest, Supertest
- **Database & Services**: Supabase (PostgreSQL, Supabase Auth)
- **Version Control**: Git & GitHub

## Requirements

Install the following before starting:

- Node.js (v20+ LTS recommended)
- npm
- Git

## Getting Started

### 1. Clone the repository

```bash
git clone https://github.com/ravenc3/CampuFix.git
cd CampuFix
```

### 2. Install Dependencies

Install frontend dependencies:
```bash
cd frontend
npm install
```

Install backend dependencies:
```bash
cd ../backend
npm install
```

### 3. Environment Configuration

- **Backend**: Copy `backend/.env.example` to `backend/.env` and adjust if needed:
  ```bash
  cp backend/.env.example backend/.env
  ```
- **Frontend**: Copy `frontend/.env.example` to `frontend/.env` if customizing the API base URL:
  ```bash
  cp frontend/.env.example frontend/.env
  ```

*Never commit or upload `.env` files.*

### 4. Database Setup (Prisma & Supabase)

Once `backend/.env` is configured with your Supabase `DATABASE_URL` and `DIRECT_URL`:

```bash
cd backend
# Deploy initial migrations
npm run prisma:deploy

# Seed initial campuses and categories
npm run prisma:seed
```

### 5. Running the Project

Start the backend:
```bash
cd backend
npm run dev
```

Start the frontend in another terminal:
```bash
cd frontend
npm run dev
```

The frontend will run at `http://localhost:5173` and communicate with the backend at `http://localhost:5000`.

### 6. Running Tests and Checks

**Backend:**
- Tests: `npm run test` (Vitest + Supertest)
- Typecheck: `npm run typecheck`
- Build: `npm run build`

**Frontend:**
- Typecheck: `npm run typecheck`
- Lint: `npm run lint`
- Build: `npm run build`

## Project Status

- **Phase 1 (P01 — Project Foundation)**: Complete. Express backend initialized with health check, centralized error handling, request logging, Zod, Vitest/Supertest. React frontend initialized with Tailwind CSS, React Router, API client, and system status page.
- **Phase 2 (P02 — Supabase and Database)**: Complete. Supabase PostgreSQL connection established with Prisma ORM (v6.19.2), all 10 domain models defined, reproducible migrations deployed, initial campuses and categories seeded, safe database health check endpoint (`/api/v1/health/db`), and 100% automated test coverage.

---

**CampuFix — Campus Maintenance Management System**
