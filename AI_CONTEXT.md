# AI Context — Single Source of Truth

> **What is this file?**
> This is the one place your team describes the project *to AI assistants*
> (GitHub Copilot, Claude, Cursor, Gemini, etc.). Every AI tool config in this
> repo points back to this file, so you only maintain **one** set of instructions.
>
> Keep it short, current, and honest. If the project changes, update this file in
> the same commit. Treat it like code.

---

## 1. Project summary

**Name:** AI-Powered Student Companion
**One-liner:** A web app that gives university students one dashboard for courses, deadlines, AI-generated study plans, lecture summaries/quizzes, and group-project tracking.
**Primary users:** University students (individually and in group projects).
**The AI-assisted component:** An LLM (called through a provider-neutral adapter) generates (a) study plans from upcoming exams/deadlines and (b) summaries and quizzes from uploaded lecture PDFs. Slow PDF extraction and LLM calls run in a background worker, not in the request path.

**Team:** Alaa Elmir, Khadija Neji, Imen Nasr — CS 488, AI-First Software Engineering.
**Status:** Design phase. Architecture and stack are *proposed*; no application code exists yet. Do not assume anything is implemented unless it is in `src/`.

Main features:
- Academic organization: courses, assignments, exams, deadlines.
- AI study planning from upcoming exams and deadlines.
- Lecture assistance: PDF upload → summary + quiz.
- Group projects: task assignment and progress tracking.
- Progress dashboard: workload, progress, upcoming deadlines.
- Deadline / task reminders via an external email or push service.

Link to design docs so the assistant can go deeper:
- Requirements (FR-1..6, NFRs, use cases): [`docs/requirements.md`](docs/requirements.md)
- Original design: `Lab5_Design_StudentCompanion (1).docx`
- Architecture: [`docs/architecture.md`](docs/architecture.md)
- Diagrams (in `docs/`): architecture, class views A/B, sequence diagrams for "Generate study plan" and "Upload lecture PDF and generate summary + quiz"
- Decisions: [`docs/decisions/`](docs/decisions/)

## 2. Tech stack

Proposed, not final. Items marked *open* are undecided; do not pick one silently, ask the team or record an ADR.

| Layer       | Choice                                                                 |
|-------------|------------------------------------------------------------------------|
| Language(s) | JavaScript/TypeScript (Node.js) — *TypeScript vs JS open*             |
| Frontend    | React or Next.js (architecture doc says Next.js / React)              |
| Backend     | Node.js + Express, single REST API (modular monolith)                  |
| Database    | PostgreSQL, hosted e.g. on Supabase — *open*                           |
| Auth        | JWT-based; password hashing; token issue/refresh                       |
| AI          | External LLM API behind a provider-neutral adapter — *provider open*  |
| Async work  | Background job queue + worker (PDF extraction, LLM calls) — *queue open* |
| Storage     | Object storage for lecture PDFs — *provider open*                      |
| Notifications | External email/push service — *provider open*                       |
| Package mgr | npm (see `stack-appendices/node.md`)                                   |
| Testing     | *open* (Vitest, Jest or `node --test`)                                 |
| Deploy      | *none yet*                                                             |

## 3. Project structure

Layered modular monolith: web client → REST API → feature modules → repository layer → DB.

Current repo:
- `docs/` — architecture, ADRs (`docs/decisions/`), changelog, setup guide, diagrams
- `scripts/` — `setup.sh`, `update-structure.sh`, `check-docs.sh`
- `stack-appendices/` — per-stack setup notes (node, python, other)
- `.github/`, `.githooks/` — CI and git hooks

Planned (create when code starts; keep each feature module separate):
- `src/` — application code, one module per area: authentication, academic management, study plan, document processing, group projects, dashboard/analytics, notifications
- `tests/` — tests

Architecture rules:
- The API layer is the single entry point: routing, input validation, authN/authZ, error handling.
- Feature modules hold business logic and reach the DB only through the repository layer.
- PDF and LLM work goes through the job queue/worker; uploads return an "accepted" response while processing continues.
- LLM access only through the AI service adapter; validate its structured output before saving.
- Modules must not call each other's internals for notifications; use events/the scheduler.

## 4. Conventions the assistant MUST follow

- **Style:** follow the existing code style and `.editorconfig`. Don't reformat unrelated code.
- **Naming:** camelCase for variables/functions, PascalCase for classes/React components/types, kebab-case for file names, snake_case for DB tables and columns.
- **Comments:** explain *why*, not *what*. Match the density of surrounding code.
- **Dependencies:** do **not** add a new library without the team agreeing first. Prefer the standard library.
- **Secrets:** never hardcode keys/passwords/LLM API keys. Use `.env` (gitignored). See `.env.example`.
- **Input handling:** validate all API input; use parameterized queries only; validate uploaded files (PDF type and size).
- **Auth:** every non-public endpoint checks the JWT and that the user owns or may access the resource.
- **LLM output:** treat as untrusted; parse into a schema, handle failure/retry, never execute it.
- **Tests:** new features come with at least one test.
- **Commits:** small and focused. Update `docs/CHANGELOG.md` when behavior changes.
- **Decisions:** a non-trivial architecture or stack choice gets an ADR from `docs/decisions/TEMPLATE.md`.
- **Workflow:** never push to `main`; work on `feat/<short-name>` branches and open a PR. See `CONTRIBUTING.md`.

## 5. What NOT to do

- Don't invent requirements — if something is unclear, ask or leave a `TODO` with your name.
- Don't present proposed design as implemented, in docs or code comments.
- Don't delete or rewrite large sections you weren't asked to touch.
- Don't commit generated files, build output, `node_modules/`, or `.env`.
- Don't run LLM or PDF processing inside a request handler.
- Don't paste private user data, credentials, or students' lecture material into AI chats.

## 6. Glossary / domain terms

- **Study plan** — set of scheduled study sessions generated from upcoming exams, topics, and student availability; can be rebalanced.
- **Study session** — one scheduled block of study within a plan.
- **Deadline** — dated item (assignment due date, exam date) tracked per course.
- **Lecture document** — a PDF the student uploads; yields extracted text, a summary, and a quiz.
- **Processing job** — queued background task (extraction + LLM call) with a tracked status and retries.
- **AI service adapter** — provider-neutral interface that builds prompts, calls the LLM, and validates structured output.
- **Group project** — shared project with members and assignable tasks; progress is derived from task status.
- **Repository layer** — data-access code that is the only path from modules to PostgreSQL.
- **Notification scheduler** — finds approaching deadlines/task assignments and sends reminders through an external service.
- **ADR** — Architecture Decision Record, stored in `docs/decisions/`.

---

_Last updated: 2026-10-26 by Imen Nasr. Review this file at the start of every work session._
