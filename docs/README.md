# CampuFix Backend Engineering, Security Audits & Operational Documentation

This directory contains the engineering, security-audit, and operational runbook deliverables for **CampuFix** (`nexora-CampuFix`), grounded in the current modular-monolith codebase (`Node.js`, `Express`, `TypeScript`, `Prisma`, `PostgreSQL / Supabase`, and `Supabase Auth`).

> **Safety & Isolation Guarantee:** All deliverables were produced without modifying live database schemas, `_prisma_migrations`, Supabase Auth records, RLS policies, GitHub repository settings, or live environment files. All verification scripts and tests run strictly in read-only or isolated fixture mode.

## Ticket Index

| Jira Ticket | Title | Deliverable | Status |
| :--- | :--- | :--- | :--- |
| **SCRUM-196** | Git Workflow, PR Review & Safe GitHub Copilot Agent Guide (Source Items 53 & 54) | [SCRUM-196-git-workflow-and-copilot-agent-guide.md](./SCRUM-196-git-workflow-and-copilot-agent-guide.md) | Complete |
| **SCRUM-195** | Modular-Monolith Architecture Boundaries | [SCRUM-195-architecture-boundaries.md](./SCRUM-195-architecture-boundaries.md) | Complete |
| **SCRUM-61** | Migration Provenance & Backup/Restore Readiness | [SCRUM-61-migration-provenance-backup-readiness.md](./SCRUM-61-migration-provenance-backup-readiness.md) | Complete |
| **SCRUM-62** | Runtime Database Privilege & Security Audit | [SCRUM-62-runtime-db-privilege-security.md](./SCRUM-62-runtime-db-privilege-security.md) | Complete |
| **SCRUM-54** | Admin Bootstrap & Operational Recovery Runbook | [SCRUM-54-admin-bootstrap-recovery.md](./SCRUM-54-admin-bootstrap-recovery.md) | Complete |
| **SCRUM-53** | Identity Reconciliation Procedure | [SCRUM-53-identity-reconciliation-procedure.md](./SCRUM-53-identity-reconciliation-procedure.md) | Complete |
| **SCRUM-56** | Request API & DB Contract Readiness (Beta 1.0) | [SCRUM-56-request-api-db-contract-readiness.md](./SCRUM-56-request-api-db-contract-readiness.md) | Complete |
| **SCRUM-55** | Legacy Request & Category Reconciliation Plan | [SCRUM-55-legacy-request-category-reconciliation.md](./SCRUM-55-legacy-request-category-reconciliation.md) | Complete |
| **Item 37** | Private Image Attachments, Validation & Scoped Storage Verification | [ITEM-37-private-attachment-storage-verification.md](./ITEM-37-private-attachment-storage-verification.md) | Complete |

## Supporting Artifacts

- Read-only DB security audit SQL: [`backend/scripts/audit-db-security.sql`](../backend/scripts/audit-db-security.sql)
- Isolated restore verification scripts: [`backend/scripts/verify-isolated-restore.sh`](../backend/scripts/verify-isolated-restore.sh) | [`backend/scripts/verify-isolated-restore.ps1`](../backend/scripts/verify-isolated-restore.ps1)
- Isolated admin bootstrap tests: [`backend/tests/admin-bootstrap.isolated.test.ts`](../backend/tests/admin-bootstrap.isolated.test.ts)
- Isolated request contract tests: [`backend/tests/request-contract.isolated.test.ts`](../backend/tests/request-contract.isolated.test.ts)
- Isolated attachment storage & ownership tests: [`backend/tests/request-attachments.isolated.test.ts`](../backend/tests/request-attachments.isolated.test.ts)
