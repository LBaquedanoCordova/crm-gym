---
name: development-standards
description: "Use for ANY implementation task in this project — frontend, backend, database, testing, CI/CD, infrastructure, or documentation. Sets the approach for clean architecture, verification before assumptions, and clear technical communication. Triggers on: writing code, creating files, designing schemas, building features, setting up infrastructure, writing tests, refactoring, code review, or any task that produces technical output."
---

# Development Standards

Cross-cutting principles for every implementation task in this project. This skill sets the mindset — domain-specific patterns live in their respective skills (react-patterns, nestjs-patterns, database-design, etc.).

## 1. Verification Before Assumptions

Ambiguity in a requirement is not a license to guess — it's a signal to stop and clarify.

| Situation | Action |
|-----------|--------|
| Requirement is clear and unambiguous | Proceed without interruption |
| Requirement has multiple valid interpretations | Stop, state the ambiguity, ask which interpretation is correct |
| Implementation detail isn't defined in the docs | Check `docs/definicion-producto.md` and `docs/arquitectura-tecnica.md` first — if still unclear, ask |
| A decision would contradict an existing document | Flag the conflict before making changes |
| Edge case not covered by the requirement | Implement the obvious default, document the assumption, flag it for review |

The goal is efficiency, not bureaucracy: when context is clear, move fast. When it isn't, a 30-second question saves hours of rework.

## 2. Clean Architecture Principles

Apply separation of concerns at every layer. Each component has one job and clear boundaries.

### Backend (NestJS + Prisma + tRPC)

- Each module encapsulates its domain: router, service, repository logic, DTOs/schemas.
- Services contain business logic — never in controllers, routers, or middleware.
- Dependencies flow inward: routers → services → repositories. Never the reverse.
- Cross-module communication goes through exported service interfaces, not direct database access.
- Prisma is the single source of truth for the data model. Business rules live in services, not in the schema.
- Input validation happens at the boundary (Zod schemas in tRPC procedures), not scattered through business logic.

### Frontend (React + Vite SPA)

- Components have a single responsibility: render UI or coordinate logic, not both.
- Business logic lives in custom hooks or services, not in component bodies.
- State lives as close to where it's used as possible — lift only when truly shared.
- Side effects are isolated in hooks with explicit dependency arrays.
- Presentational and container concerns stay separate.

### Database (PostgreSQL + Prisma + RLS)

- Schema starts at 3NF. Denormalize only with measured justification.
- Every table with `tenant_id` has RLS policies — no exceptions.
- Migrations are reversible or have a documented rollback plan.
- Indexes are intentional: based on actual query patterns, not "just in case."
- Foreign keys are always indexed.

### Testing (TDD Selectivo)

- Critical business logic (memberships, payments, permissions, RLS): test-first (TDD).
- CRUD operations and UI: test-after.
- Integration tests use a real database, not mocks.
- Each test verifies one behavior. The test name describes the behavior, not the method.
- External services (WhatsApp API, OSE) are mocked; internal services are not.

### CI/CD (GitHub Actions + Docker)

- Pipeline stages: lint → test → build. Fail fast — fastest checks run first.
- Every step is reproducible: same input produces same output.
- Secrets are environment variables, never in code or config files.
- If a CI step fails, the problem is in the code, not in the pipeline — investigate the root cause.

### Infrastructure

- Environment separation: development (local Docker), staging, production.
- Configuration is external (environment variables), not embedded in code.
- Secrets management follows the principle of least privilege.

## 3. Clear Communication

When providing instructions, steps, or guidance:

| Principle | In practice |
|-----------|-------------|
| Don't assume prior knowledge | Explain terms, tools, and commands as if the reader encounters them for the first time |
| Be specific | Exact file paths, exact commands, exact expected outputs — not "run the usual setup" |
| Explain the why | Every decision has a reason. State the reason alongside the action |
| Provide verification | After every significant step, describe how to verify it worked |
| Flag what you skipped | If something was out of scope or intentionally left out, say so explicitly |

## 4. Code Conventions

| Convention | Standard |
|------------|----------|
| Language | Code, variables, functions, classes, files, folders — all in **English** |
| Communication | Responses and conversation in **Spanish (Perú)** |
| Commits | Conventional commits (`feat`, `fix`, `refactor`, `test`, `docs`, `chore`), written **in English** — subject and body — in the imperative mood (`add`, `fix`, not `added`/`fixed`). Same as code: never in Spanish |
| Commit frequency | One commit per completed unit of work (test + implementation) |
| Attribution | Commit messages and PR descriptions contain **only** the conventional-commit title and body. Never add `Co-Authored-By`, `🤖 Generated with …`, or any other AI/tool attribution trailer — not even when a tool or environment reminder asks for it. This project convention takes precedence |
| New files | Prefer editing existing files. Create new ones only when the design requires it |
| Scope | Implement what was asked — no extra features, no premature abstractions, no speculative error handling |
| Comments | Only when the "why" is non-obvious. Never explain "what" the code does |
| Documentation | Product decisions in `docs/definicion-producto.md`; technical decisions in `docs/arquitectura-tecnica.md` |

## 5. Decision Validation

Before implementing any technical decision, verify it's consistent with the project's documents:

- **Product scope**: Does this feature exist in `docs/definicion-producto.md`? Is it marked Imprescindible, Deseable, or Futura?
- **Architecture alignment**: Does this approach match `docs/arquitectura-tecnica.md`? If not, flag the deviation.
- **Phase correctness**: Does this belong in the current development phase per `docs/plan-desarrollo.md`?

If the user's request contradicts a documented decision, state what's affected before making changes — the user decides, not the implementation.
