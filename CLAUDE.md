# CLAUDE.md

This file gives Claude (Claude Code, the Claude desktop/web app, and the Claude
VS Code extension) context about this repository.

**Read [`AI_CONTEXT.md`](AI_CONTEXT.md) first — it is the single source of truth**
for the project summary, tech stack, structure, and conventions. Everything below
just adds Claude-specific working notes.

## Project in one line

AI-Powered Student Companion: Node/Express REST API + React/Next.js client for
courses, deadlines, AI study plans, and PDF summaries/quizzes. Design phase;
stack is proposed, not implemented.

## How to work in this repo

- Follow every rule in `AI_CONTEXT.md` (style, secrets, dependencies, tests, commits).
- Before making changes, skim `docs/architecture.md` and the latest entries in
  `docs/decisions/` so your changes fit existing decisions.
- Check whether code exists in `src/` before claiming a feature is implemented.
  Docs describe a proposed design.
- Plan first for anything touching more than two files; wait for approval.
- Keep changes small and focused. Explain non-obvious choices in the PR description.
- When behavior changes, update `docs/CHANGELOG.md` in the same change.
- Open-stack choices (TypeScript, DB host, queue, LLM provider, test runner):
  ask or write an ADR. Don't decide silently.
- Never push to `main`. Use `feat/<short-name>` branches and PRs (`CONTRIBUTING.md`).
- Run the project's tests before claiming something works; report real output.
- Windows + Git Bash dev machines: use forward slashes, LF line endings.

## Architecture guardrails

- API layer: routing, validation, JWT auth, errors. No business logic.
- Feature modules reach the DB only through the repository layer.
- PDF extraction and LLM calls run in the background worker, never in a request handler.
- LLM calls go through the AI service adapter; validate structured output against a schema.
- Every protected endpoint checks the token and resource ownership.

## Useful commands

```bash
# one-time setup (git hooks):  ./scripts/setup.sh
# refresh README tree:         ./scripts/update-structure.sh
# check docs consistency:      ./scripts/check-docs.sh
# install deps:   npm install        # once package.json exists
# run the app:    npm run dev        # TODO: confirm once scaffolded
# run tests:      npm test           # TODO: runner not chosen
# lint/format:    npm run lint && npm run format
```

## Project-specific guidance

- Never claim proposed features (queue, scheduler, notifications) exist until code lands.
- Lecture PDFs and LLM prompts may contain student data. Don't log full contents.
- `Lab5_Design_StudentCompanion (1).docx` is the original design source; `docs/*.png` hold the diagrams.
- Add recurring mistakes here as they appear.
