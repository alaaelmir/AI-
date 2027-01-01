# Full Setup Guide

Expo (React Native) client in `src/`, Supabase (Postgres, Auth, Storage, Edge Functions)
in `supabase/`. See `docs/decisions/0007-*.md` and `0008-*.md`.

## Prerequisites

- Git and **Node.js 24** (the tests run `.ts` files directly; CI uses Node 24)
- A Supabase project (free tier is enough) and the Supabase CLI (`supabase --version`)
- A Groq API key for study plans and lecture summaries. Everything else works without it.

## First run

```bash
git clone <your-repo-url> && cd <repo>
./scripts/setup.sh                 # git hooks (Git Bash / WSL; PowerShell: bash ./scripts/setup.sh)

cd src && npm install
cp ../.env.example .env            # fill EXPO_PUBLIC_SUPABASE_URL and EXPO_PUBLIC_SUPABASE_ANON_KEY
npx expo start --web               # http://localhost:8081
```

## Backend (once per Supabase project)

```bash
supabase login                     # opens a browser; or: supabase login --token <token>
supabase link --project-ref <ref>
supabase db push --yes             # applies supabase/migrations/*
supabase secrets set LLM_BASE_URL=https://api.groq.com/openai/v1 LLM_API_KEY=... LLM_MODEL=openai/gpt-oss-120b
# optional: plan without the LLM (ADR 0015)
# supabase secrets set PLAN_STRATEGY=rules
for d in supabase/functions/*/; do
  fn=$(basename "$d"); [ "$fn" = _shared ] || supabase functions deploy "$fn"
done
```

- `pg_cron` must be enabled (Dashboard > Database > Extensions) before migration `0007`.
- If you ran older migrations by hand in the SQL editor, mark them applied first:
  `supabase migration repair --status applied 0001 0002` (list the ones you ran).
- Optional demo data: set `v_email` (your account) and `v_email2` (a teammate's account) at the top of
  `supabase/seed.sql`, then paste it in the SQL editor. Both accounts must be registered first. Re-run it
  on the morning of a demo so the dates are fresh.
- Check for drift any time: `./scripts/check-deploy.sh`. Redeploy a function whenever its code
  or the `_shared/` files it imports change; a stale function keeps running the old code.
- For the shared project these commands now run automatically on every merge to `main`
  (see [CI/CD](#cicd)). Run them by hand only for a new project or to debug a deploy.

### Push notifications (optional, #118)

Works in the Android app only, not in the browser.

1. Set a long random secret: `supabase secrets set PUSH_SECRET=<secret>`.
2. Enable `pg_cron` and `pg_net` (Dashboard > Database > Extensions).
3. In the SQL editor, with your own values (do not commit them):

```sql
select cron.schedule('send-push', '*/5 * * * *', $$
  select net.http_post(
    url := 'https://<project-ref>.supabase.co/functions/v1/send-push',
    headers := jsonb_build_object(
      'Authorization', 'Bearer <anon key>', 'x-push-secret', '<secret>'))
$$);
```

To get them on an Android phone (ADR 0017), from `src/`:

1. In the [Firebase console](https://console.firebase.google.com) create a project and add an Android
   app with the package name `com.studycompanion.app`. Save its `google-services.json` in `src/` and add
   `"googleServicesFile": "./google-services.json"` under `expo.android` in `app.json`. The file is
   ignored by git.
2. Run `npx eas-cli login`, then `npx eas-cli init` (adds the project ID to `app.json`).
3. Give Expo the Firebase key for sending (FCM V1): `npx eas-cli credentials`, Android, Google Service
   Account. Never commit that key.
4. Build and install: `npx eas-cli build --profile development --platform android`. The build does not
   see ignored files, so give it `google-services.json` as an EAS file environment variable or add an
   `.easignore` that keeps it.
5. Run `npx expo start --dev-client`, open the app on the phone, and turn on **Profile > Phone notifications**.

## CI

CI runs on the team's self-hosted runner.

- **Windows runners:** install Git for Windows in its default folder (`C:\Program Files\Git`). The
  workflow puts its `bin` first on `PATH`, so WSL's `bash.exe` is not picked.
- A pull request may not add a migration numbered at or below the highest on `main`
  (`scripts/check-migrations.sh`). The check runs when the pull request is pushed; if `main` has moved
  since, run `git fetch` and then the script, or update the branch.
- A new push to a pull request cancels its older run.

## Tests

```bash
cd src
npm run typecheck
npm run test:unit    # validators, dashboard maths, quiz scoring, etc.
npm run test:sql     # applies every migration to an in-memory Postgres and runs supabase/tests/*.sql
npm test             # all of the above except typecheck
```

`test:sql` uses PGlite with small stubs of Supabase's `auth` and `storage`, and skips the
`pg_cron` migration. After changing a policy, also paste the matching file from
`supabase/tests/` into the Supabase SQL editor; it rolls back and ends with "ALL ... PASSED".

## End-to-end tests

Automated checks against the **real Supabase project**, using a **dedicated test account**. Never use a real
student account: the tests create and delete data (everything they add has the course code prefix `E2E `).

One-time setup:

1. Register an account for tests (for example `e2e-test@example.com`) and confirm its email if your project requires it.
2. Add its credentials to `src/.env` (git-ignored) next to the Supabase URL and anon key:
   ```
   E2E_EMAIL=e2e-test@example.com
   E2E_PASSWORD=a-long-random-password
   ```
3. `cd src && npx playwright install chromium` (downloads the browser once).

Run everything with one command:

```bash
cd src
npm run test:e2e              # functions script, then the browser test
npm run test:e2e:functions    # only the Edge Function script
npm run test:e2e:web          # only the Playwright test (starts `expo start --web` for you)
```

What it checks:

- **Browser (`src/e2e/web.spec.ts`):** log in, open Courses, add a course and see it listed; a wrong password stays on the login screen.
  Register is not automated because it would leave a new auth user behind on every run.
- **Edge Functions (`src/e2e/functions.e2e.mjs`):** login, then for `generate-plan`, `process-document` and `reschedule-session`
  the response codes for no token (401), empty body (400) and unknown id (404). It then adds a course and an exam, generates a plan,
  moves a session (200, or 422 if a rule rejects it), uploads a generated PDF, and waits for `process-document` (202) to reach READY with a 5-question quiz.
- The plan and PDF steps call the real LLM, so a run uses a few Groq requests and takes about a minute. If the project has no `LLM_*`
  secrets those steps are reported as SKIP.
- These tests are not part of `npm test` or CI because they need real credentials.

## CI/CD

Live app: https://alaaelmir.github.io/AI-/

```
PR opened/updated ──> CI ──(green)──> merge allowed
merge to main ──> CI ──(green)──> Deploy: supabase job ──> web job
```

**CI** (`.github/workflows/ci.yml`) runs on every PR and every push to `main`: typecheck,
unit tests, SQL tests (PGlite), docs reminder. `main` is protected by the `protect-main`
ruleset: changes only through a PR, the `checks` job must pass, no force-push, no bypass.

**Deploy** (`.github/workflows/deploy.yml`) starts only after CI passes for a push to `main`,
and deploys exactly the commit CI tested. One deploy runs at a time.

1. `supabase` job: `supabase link`, `supabase db push --yes`, deploys every folder in
   `supabase/functions/` except `_shared`, then `scripts/check-deploy.sh` (fails on drift).
2. `web` job (after 1): `expo export --platform web` with base URL `/AI-` (set by
   `src/app.config.js` only when `EXPO_BASE_URL` is set), published to GitHub Pages.

**Configuration** (repo Settings > Secrets and variables > Actions; owner only):

| Name | Kind | Value |
| --- | --- | --- |
| `SUPABASE_ACCESS_TOKEN` | secret | Personal access token of a project Owner/Developer. If scoped, it needs read on Project Settings, API Keys and API Key Secrets, write on Database and Edge Functions. |
| `SUPABASE_PROJECT_REF` | secret | Project ID (`https://<ref>.supabase.co`) |
| `SUPABASE_DB_PASSWORD` | secret | Database password (reset in Project Settings > Database if lost) |
| `EXPO_PUBLIC_SUPABASE_URL` | variable | Project URL; public, it ships in the web bundle |
| `EXPO_PUBLIC_SUPABASE_ANON_KEY` | variable | Anon/publishable key; public, it ships in the web bundle |

Without the three secrets the Supabase steps skip with a warning instead of failing.
The LLM key is never in GitHub: it stays a Supabase Edge Function secret (see above).
Pages source must be "GitHub Actions" (Settings > Pages). In Supabase, Authentication >
URL Configuration: Site URL and a Redirect URL of `https://alaaelmir.github.io/AI-/`
(keep `http://localhost:8081` for local dev), or sign-up emails link to localhost.

**Run a deploy by hand:** Actions > Deploy > Run workflow (deploys the current `main`), or
re-run a failed run from its page once the cause is fixed. Read the failed step's log first:
an authorization error means the access token or its permissions, not the code.

**Roll back:** revert the bad PR on GitHub (PR page > Revert), merge the revert PR, and the
normal pipeline redeploys the previous functions and web app. Migrations do **not** roll back:
`db push` only applies new files. To undo a migration, add a new migration that reverses it;
never edit or delete one that is already applied.

## Performance measurements

`npm run perf` (from `src/`) measures NFR-1, NFR-2 and NFR-3 against the deployed project, using the same dedicated
test account as the end-to-end tests (`E2E_EMAIL`, `E2E_PASSWORD`; see above). It prints a markdown table to paste into
`docs/requirements.md` section 12.2.

| NFR | What it times | Target |
| --- | --- | --- |
| NFR-1 | 30 reads of courses, items, study sessions and documents, one after another, then 10 in parallel | p95 under 500 ms |
| NFR-2 | A 20-page PDF: document row plus storage upload (6 times), then the `process-document` request until its 202 | under 2 s |
| NFR-3 | From the 202 until the 20-page PDF is READY or FAILED (a real LLM call) | under 2 min, ends READY |

- It exits with code 1 if a target is missed. **Open one issue per missed target.**
- Limits: one account on one machine over the public internet, so the numbers include your network. The parallel run
  is 10 clients from one account, not the 100 users in NFR-1. Run it from the same place each time and note it.
- It uses one document job of the daily limit (20) and one Groq call, and deletes everything it created.
- Options: `PERF_READS` (default 30), `PERF_PARALLEL` (default 10), `PERF_PAGES` (default 20).

## Smoke test (two accounts)

The end-to-end tests above cover login, courses and the Edge Functions. Groups, notifications and the two-account
checks are still manual. Before a demo, with accounts A and B:

1. A: add a course, an exam, an assignment due tomorrow. Dashboard shows it; Alerts gets a
   deadline notification within 15 minutes.
2. A: Plan tab, generate a plan, reschedule one session onto another (rejected: overlap), mark one
   done, skip one, press Rebalance (the skipped one is rescheduled).
3. A: Lectures tab, upload a text PDF. It reaches READY; take the quiz. Upload a scanned PDF;
   it ends FAILED with a reason.
4. A: Groups tab, create a project, add B by email, create a task for B (needs 2 members).
   B: sees the project, gets an Alerts entry, sets the task to Done. A's progress updates.
5. B cannot see A's courses, documents or study sessions.

## Troubleshooting

- **`./scripts/setup.sh` fails in PowerShell:** run it from Git Bash, or `bash ./scripts/setup.sh`.
- **Plan or lecture calls fail:** check `supabase secrets list` shows the three `LLM_*` secrets and
  the functions are deployed (`./scripts/check-deploy.sh`).
- **Rebalance regenerates instead of rebalancing:** `generate-plan` is stale; redeploy it.
- **Reschedule says permission denied:** migration `0004` is applied but `reschedule-session` is not deployed.
- **`supabase login` says "non-TTY":** use `supabase login --token <token>`.
