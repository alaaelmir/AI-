# CLAUDE.md

This file gives Claude (Claude Code, the Claude desktop/web app, and the Claude
VS Code extension) context about this repository.

**Read [`AI_CONTEXT.md`](AI_CONTEXT.md) first — it is the single source of truth**
for the project summary, tech stack, structure, and conventions. Everything below
just adds Claude-specific working notes.

## Project in one line

AI-Powered Student Companion: Express REST API + Next.js client for courses,
deadlines, algorithmic study plans, and LLM lecture summaries/quizzes. Design
is accepted for MVP; no application code yet.

## How to work in this repo

- Follow every rule in `AI_CONTEXT.md` (style, secrets, dependencies, tests, commits).
- Before making changes, skim `docs/requirements.md`, `docs/architecture.md`, and
  `docs/decisions/`.
- Check whether code exists in `apps/` before claiming a feature is implemented.
- Plan first for anything touching more than two files; wait for approval.
- Keep changes small and focused. Explain non-obvious choices in the PR description.
- When behavior changes, update `docs/CHANGELOG.md` in the same change.
- Never push to `main`. Use `feat/<short-name>` branches and PRs (`CONTRIBUTING.md`).
- Run the project's tests before claiming something works; report real output.
- Windows + Git Bash dev machines: use forward slashes, LF line endings.

## Architecture guardrails

- API layer: routing, validation, JWT auth, errors. No business logic.
- Feature modules reach the DB only through the repository layer.
- PDF extraction and LLM calls run in the background worker, never in a request handler.
- LLM calls go through the AI service adapter; validate structured output against a schema.
- Do not call the LLM from study-plan generation.
- Every protected endpoint checks the token and resource ownership.

## Useful commands

```bash
# one-time setup (git hooks):  ./scripts/setup.sh
# refresh README tree:         ./scripts/update-structure.sh
# check docs consistency:      ./scripts/check-docs.sh
# install deps:   npm install        # once package.json exists
# run the app:    npm run dev        # TODO: confirm once scaffolded
# run tests:      npm test           # Vitest, once scaffolded
```

## Project-specific guidance

- Never claim proposed features (queue, scheduler, notifications) exist until code lands.
- Lecture PDFs and LLM prompts may contain student data. Don't log full contents.
- `Lab5_Design_StudentCompanion (1).docx` is the original design source; `docs/*.png`
  are Lab 5 figures. If a PNG disagrees with `docs/architecture.md`, follow the markdown.
- Add recurring mistakes here as they appear.
