# Full Setup Guide

The application is **not scaffolded yet**. This page lists the environment the
locked stack expects so a teammate can start the MVP from a clean machine.
Replace the TODO run commands when `package.json` exists.

## Prerequisites

- Git
- **Node.js 20+** (CI uses Node 20)
- **PostgreSQL 16** (local install or Docker), empty database
- A code editor with an AI assistant (Cursor or VS Code + Copilot)

Optional later: an OpenAI-compatible API key for FR-3. Study-plan and academic
features must run without a key.

## Steps

```bash
# 1. Clone
git clone <your-repo-url>
cd <repo>

# 2. One-time project setup (git hooks, etc.)
#    Git Bash / WSL:  ./scripts/setup.sh
#    PowerShell:      bash ./scripts/setup.sh

# 3. Environment variables
cp .env.example .env
# edit .env — at minimum DATABASE_URL

# 4. Install dependencies (after the MVP scaffold exists)
#    npm install

# 5. Database
#    create database, run migrations (command TBD at scaffold)

# 6. Run API, worker, and web (commands TBD at scaffold)
#    npm run dev

# 7. Tests
#    npm test
```

Windows: use Git Bash or WSL for `scripts/*.sh`. Keep LF line endings
(`.editorconfig`).

## Environment variables

See `.env.example`. Never commit `.env`.

## Troubleshooting

- **Problem:** `./scripts/setup.sh` fails in PowerShell
  **Fix:** run it from Git Bash, or `bash ./scripts/setup.sh`.

- **Problem:** LLM calls fail with 401
  **Fix:** FR-3 needs `LLM_API_KEY`. Other features should still work.
