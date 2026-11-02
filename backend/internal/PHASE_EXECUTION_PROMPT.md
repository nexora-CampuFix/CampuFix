# CampuFix — Phase Execution Instructions

Before starting any work:

1. Read AGENT_INSTRUCTIONS.md.
2. Read IMPLEMENTATION_STATUS.md.
3. Read the next incomplete phase document.
4. Inspect the existing code before modifying anything.

## Implementation

- Implement ONLY the next incomplete phase.
- Follow BLUEPRINT.md, DECISIONS.md, and ARCHITECTURE.md.
- Preserve existing working functionality.
- Do not introduce unrelated features or change agreed decisions.
- Do not duplicate existing implementations.

## Testing

Test actual functionality, not just compilation.

- Run relevant automated tests.
- Test successful and unsuccessful scenarios.
- Test relevant permissions and security restrictions.
- Manually verify frontend/backend functionality when applicable.
- Never claim a test passed unless it was executed.
- Document anything that could not be tested.

## Documentation

After implementation, update:

- IMPLEMENTATION_STATUS.md
- ARCHITECTURE.md, DATABASE_SCHEMA.md, API_CONTRACT.md,
  openapi.yaml, or DEVELOPMENT_GUIDE.md when affected.

Only mark a phase COMPLETE when its acceptance criteria are verified.

Record implementation details, test results, known issues, and the next phase.

## Finish

Provide a concise report containing:
- Phase implemented.
- Files created/modified.
- Tests performed and results.
- Known issues.
- Documentation updated.
- Phase status.
- Next phase.

Stop after the current phase. Do not automatically start another phase.