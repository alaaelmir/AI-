# Architecture

> How the system is built **today** (the MVP in `src/` and `supabase/`), and how
> it differs from the Lab 5 design. Stack decisions: ADR 0007 (Expo + Supabase +
> LLM study plans) and ADR 0008 (lecture PDFs in an Edge Function). The Lab 5
> design (Next.js + Express + worker, ADRs 0002 to 0006) is kept as the
> post-MVP target in §8. Requirement status per FR is in
> [`requirements.md`](requirements.md) §12.

## 1. Overview

The Student Companion is an Expo (React Native) app, also run in a browser, on
top of Supabase. There is no custom API server. The client talks to Supabase
directly for ordinary data; row-level security (RLS) is the authorization layer.
Edge Functions hold the work that must not run in the client: LLM calls,
PDF and recording processing, the validated session move and push sending. Database triggers and `pg_cron`
produce in-app notifications.

Methodology: Scrum with two-week sprints (set in ADR 0002, whose layered
monolith design is the post-MVP target, not this build).

## 2. Component diagram

```mermaid
flowchart LR
    Student --> App["Expo client<br/>(React Native / web)"]

    App -->|"supabase-js, user JWT"| DB[("Supabase Postgres<br/>RLS on every table")]
    App -->|"upload PDF"| Store[("Storage bucket<br/>lectures")]
    App -->|"invoke, user JWT"| GP["generate-plan"]
    App -->|"invoke, user JWT"| RS["reschedule-session"]
    App -->|"invoke, user JWT"| PD["process-document"]
    App --> Auth["Supabase Auth"]

    GP -->|"caller's JWT (RLS)"| DB
    RS -->|"read: JWT, write: service role"| DB
    PD -->|"service role"| DB
    PD --> Store
    PD --> PDF["unpdf text extraction"]

    GP --> LLM["OpenAI-compatible LLM API<br/>Groq gpt-oss-120b"]
    PD --> LLM
    App -->|"invoke, user JWT"| Other["other functions (table below)"]
    Other --> DB
    Other --> LLM

    Triggers["DB triggers<br/>task assigned, document ready"] --> DB
    Cron["pg_cron every 15 min<br/>deadline scan"] --> DB
```

External systems: the LLM API only. The key (`LLM_API_KEY`) exists only as an
Edge Function secret. The app holds the Supabase URL and anon key.

### Component responsibilities

| Component | Responsibility |
| --- | --- |
| Expo client (`src/`) | Screens (Home, Courses, Upcoming, Plan, Lectures (tab id `documents`), Groups, Alerts, Profile, Dashboard), forms, PDF picker, quiz, polling. Reads and writes simple data through `supabase-js`. Pure helpers in `src/lib/` (dashboard, reschedule preview, quiz scoring). Never calls the LLM. |
| Supabase Auth | Registration, login, sessions, password hashing. No auth code in the app. |
| Postgres + RLS | Persistence and authorization: one owner per row, membership checks for group projects. Security-definer functions for membership, `add_project_member`, notifications. |
| `generate-plan` | Checks the caller, reads their upcoming exams and sessions, asks the planner for sessions (the LLM, or rules if `PLAN_STRATEGY=rules`, ADR 0015), validates with `_shared/validate.ts`, then swaps the plan in one transaction (`replace_study_sessions`). Also handles rebalance. |
| `reschedule-session` | Validates a session move (future, before the exam, daily window, no overlap, day and week caps) and writes it with the service role, because clients cannot update `starts_at`. |
| `process-document` | Checks ownership, rate limit and claim, answers `202`, then in the background: download, `%PDF-` / size / page checks, text extraction, LLM summary + quiz (with capped course background) with up to 3 attempts, validation with `_shared/validate-doc.ts`, ends `READY` or `FAILED`. |
| `process-recording` | Same checks for an audio document (ADR 0013): answers `202`, has Groq Whisper transcribe it from a short-lived signed URL, stores the transcript in `document_pages`, deletes the audio, then writes summary and quiz. 2 recordings per 24 h (`recording_runs`). |
| `generate-flashcards` | Checks ownership and the daily lecture limit, makes cards from the stored page text, validates them with `_shared/validate-cards.ts`, saves them (ADR 0010). |
| `explain-answer` | Checks ownership, returns the cached explanation of a quiz question or makes one within the daily lecture limit, validates it with `_shared/validate-explanation.ts` (ADR 0011). |
| `ask-lecture` | Checks ownership, picks the pages matching the question (`_shared/pick-pages.ts`), applies the daily question limit, validates the cited pages with `_shared/validate-chat.ts`. Stores no text (ADR 0012). |
| `ask-copilot` | Reads the caller's open work and quiz scores with their JWT, applies the daily limit, validates the cited keys (`_shared/copilot.ts`). Read-only, stores no text (ADR 0018). |
| `suggest-tasks` | Owner only: drafts a task split within the daily limit, validates it with `_shared/validate-tasks.ts`, saves nothing (ADR 0014). |
| `extract-deadlines` | Proposes exams and assignments from a course syllabus within the daily limit; dates are read from the quoted line by `_shared/validate-deadlines.ts`; saves nothing (ADR 0020). |
| `translate-text` | Checks ownership, returns a saved translation or translates the stored summary or explanation within the daily lecture limit, validates with `_shared/validate-translation.ts` (ADR 0016). |
| `study-notes` | Checks ownership, returns the saved examples and definitions of a lecture or writes them from its page text within the daily lecture limit, validates with `_shared/validate-notes.ts` (ADR 0023) |
| `generate-exam` | Builds a mock exam from a course's stored lecture text, saves the answer key with the service role, and returns questions without answers (ADR 0021). |
| `submit-exam` | Grades a mock exam. Choice questions are marked exactly; short answers are AI estimates. The report is stored only after submit (ADR 0021). |
| `suggest-subtasks` | Drafts steps for an assignment the caller owns, within the daily lecture limit, validates them with `_shared/validate-subtasks.ts`, saves nothing (ADR 0022). |
| `send-push` | Called on a schedule with `PUSH_SECRET`; sends unsent notifications to registered phones with generic text (ADR 0017). |
| Storage | Private `lectures` bucket, PDF, Word, PowerPoint, TXT and Markdown, 50 MB ceiling (25 MB in the app and function), objects under `<user_id>/`. Private `avatars` bucket, jpg, png or webp, 2 MB, one file per student. |
| Storage (audio) | Private `recordings` bucket, audio types only, 25 MB, objects under `<user_id>/`. Emptied after transcription. |
| Notifications | `notifications` rows created only by triggers and `create_deadline_notifications()` (`pg_cron`). The app polls and lets the student mark them read. |
| Dashboard | Computed in the client from the student's own rows (`src/lib/dashboard.ts`); no server module. |

## 3. Layout

| Path | Contents |
| --- | --- |
| `src/` | Expo app: `App.tsx`, `screens/`, `components/`, `lib/` |
| `supabase/migrations/` | `0001` to `0039` (no `0024`): schema, RLS, triggers, cron, review fixes, course details, rate limit, semester, page text, quiz scoring, completion times, flashcards, quiz explanations, syllabus, chat limit, study rewards, reminders, busy times, translations, task reassignment, focus timer, study rooms, copilot limit, recordings, push tokens, mock exams, emergency study, item grades, material shares, profile photos |
| `supabase/functions/` | `generate-plan`, `reschedule-session`, `process-document`, `process-recording`, `send-push`, `generate-exam`, `submit-exam`, and `_shared/` validators with tests |
| `supabase/tests/` | SQL tests run on PGlite by `npm test` |

## 4. Data model

UUID primary keys, `snake_case` names. Every user-owned row has `user_id`
defaulting to `auth.uid()`.

| Table | Purpose | Notes |
| --- | --- | --- |
| `courses` | Course of a student | `code`, `name`, `archived`, optional `professor`, `description`, `semester` (free text, up to 40 characters) and `syllabus` (up to 4000 characters). |
| `items` | Exam or assignment | `type` is `exam` or `assignment` (replaces AcademicItem, Assignment, Exam and the factory). `done` is the `OPEN`/`DONE` status. Assignment fields: `weight`, `est_hours`, `hours_logged`. Exam fields: `duration_min`, `topics`. `completed_at` is set and cleared by a trigger. |
| `study_sessions` | One scheduled study block | Belongs to an exam item. A "study plan" is the set of a student's sessions; there is no `StudyPlan` table. `completed_at` as for `items`. |
| `documents` | Lecture PDF | Status `PROCESSING`/`READY`/`FAILED`, `summary`, `quiz` (JSON array of questions) live here. Clients cannot update it. |
| `material_shares` | A lecture shared with one classmate | Owner shares and revokes through functions. The recipient reads the summary, quiz and flashcards; the PDF path is not returned. |
| `document_pages` | Text of one lecture page | Page number and text (ADR 0009). Owner reads; only `process-document` writes. |
| `flashcards`, `flashcard_reviews` | Cards of a lecture and the answers to them | Owner reads, rewords and deletes cards and adds reviews; only `generate-flashcards` creates cards. |
| `quiz_explanations` | Why a quiz answer is correct | Cached per question. Owner reads; only `explain-answer` writes. |
| `chat_messages` | One row per chat question sent to the model | Limit of 10 per 24 h. No text. Service role only. |
| `copilot_questions` | One row per copilot question sent to the model | Limit of 10 per 24 h. No text. Service role only. |
| `translations` | French or Arabic summary and explanations | Cached per lecture, text and language. Owner reads; only `translate-text` writes. |
| `study_notes` | Examples and definitions of a lecture | One row per lecture. Owner reads; only `study-notes` writes. |
| `reward_settings`, `xp_events` | Reward on/off and weekly goal; points earned | Owner reads both and edits settings. Only triggers write points, once per event. |
| `busy_times` | Weekly times with no study | Owner adds and deletes. Read by `generate-plan` and `reschedule-session`; labels are not sent to the LLM. |
| `focus_logs` | Saved focus sessions | Owner reads, adds and deletes; no updates. The running timer is kept on the device. A session may name one of the owner’s assignments; a trigger then adds the time to its `hours_logged` (migration 0037). |
| `study_rooms`, `study_room_members`, `study_room_goals` | Shared timer and goals | Membership RLS. The timer is written only by `control_room_timer()` (ADR 0019). Realtime reloads open rooms. |
| `quiz_attempts` | A submitted quiz | Answers, score, total. A trigger calculates score and total; clients send only the answers. |
| `document_jobs` | One row per processing run | Rate limit (20 per 24 h). Service role only. |
| `recording_runs` | One row per transcription attempt | 2 recordings per 24 h, 3 attempts each. Service role only. |
| `profiles` | Name, email and optional photo path | Name and email are written by triggers on `auth.users`. The owner can set `avatar_path`. Visible to people sharing a project. The photo file is in the private `avatars` bucket. |
| `group_projects`, `project_members`, `tasks` | Group work | Access by membership. Members are added only through `add_project_member`. `group_projects.course_label` copies the course code for display, because members cannot read the owner's courses. Only the owner can delete a task or the project. `tasks.completed_at` follows the `DONE` status, set by a trigger. |
| `notifications` | In-app notifications | Types `DEADLINE`, `TASK_ASSIGNED`, `DOCUMENT_READY`, `EXAM_SOON`, `MISSED_SESSION`, `BEHIND`. Unique `dedupe_key` per user. |
| `notification_settings` | On/off switch per notification type | Owner reads and edits. A trigger drops switched-off types. |

```mermaid
erDiagram
    AUTH_USERS ||--o| PROFILES : "has"
    AUTH_USERS ||--o{ COURSES : "owns"
    COURSES ||--o{ ITEMS : "has exams and assignments"
    ITEMS ||--o{ STUDY_SESSIONS : "exam has sessions"
    COURSES ||--o{ DOCUMENTS : "has lecture PDFs"
    DOCUMENTS ||--o{ QUIZ_ATTEMPTS : "is taken as"
    DOCUMENTS ||--o{ DOCUMENT_JOBS : "is processed by"
    AUTH_USERS ||--o{ GROUP_PROJECTS : "owns"
    COURSES |o--o{ GROUP_PROJECTS : "optional link"
    GROUP_PROJECTS ||--o{ PROJECT_MEMBERS : "has"
    GROUP_PROJECTS ||--o{ TASKS : "has"
    AUTH_USERS ||--o{ PROJECT_MEMBERS : "is"
    AUTH_USERS |o--o{ TASKS : "assigned to"
    AUTH_USERS ||--o{ NOTIFICATIONS : "receives"
```

Differences from the Lab 5 class diagrams ([2a](figure-2a-class-academic.png), [2b](figure-2b-class-lectures-groups.png)): no `AcademicItem` hierarchy, no
`StudyPlan`, `Summary`, `Quiz` or `Question` tables (summary and quiz are
columns on `documents`), no `ProcessingJob` (state is on `documents` and
`document_jobs`), no `Quiz.difficulty`, no `Exam.getReadiness()`.

## 5. Key flows

### Generate a study plan (UC-2 / FR-2)

1. The student picks upcoming exams, weekly hours, a daily window and optional
   topics on the Plan screen.
2. The client invokes `generate-plan` with `exam_ids`, `weekly_hours`, the
   time-zone offset and the window.
3. The function authenticates the caller and loads their open, future exams
   through RLS. None found: `NoUpcomingExams` (422), nothing changes.
4. It builds a prompt with the exams, already booked sessions and limits, and
   asks the LLM for JSON (up to 2 attempts).
5. `validate.ts` rejects the whole plan if any rule is broken (FR-2.10). Never
   repaired. All attempts failed: `PlanGenerationFailed` (502).
6. `replace_study_sessions` swaps the unfinished sessions in one transaction;
   `PlanChanged` (409) if they changed meanwhile.
7. The function returns the sessions; the client shows them by day.

```mermaid
sequenceDiagram
    actor S as Student
    participant C as Expo client
    participant G as generate-plan
    participant DB as Postgres (RLS)
    participant L as LLM API
    S->>C: pick exams, weekly hours, window
    C->>G: invoke (user JWT)
    G->>DB: load upcoming exams and booked sessions
    alt no upcoming exams
        G-->>C: NoUpcomingExams (422)
    else exams found
        loop up to 2 attempts
            G->>L: prompt with exams and limits
            L-->>G: JSON sessions
            G->>G: validate.ts (reject, never repair)
        end
        alt a plan passed
            G->>DB: replace_study_sessions (one transaction)
            G-->>C: 200 sessions (PlanChanged 409 if sessions changed)
        else all attempts failed
            G-->>C: PlanGenerationFailed (502)
        end
    end
    C-->>S: plan shown by day
```

Rebalance is the same call with `rebalance: true`. Moving one session goes
through `reschedule-session`.

### Upload a lecture PDF and generate study material (UC-5 / FR-3)

1. The student picks a PDF and a course. The client uploads it to the
   `lectures` bucket and inserts a `documents` row with status `PROCESSING`.
2. The client invokes `process-document`. The function checks ownership,
   the 20-per-day limit and claims the row (compare-and-swap), then returns
   `202` with the document id.
3. After the response (`EdgeRuntime.waitUntil`): download the file, check
   size and content, extract the text of every page, slide or section (ADR 0024). Under 200 characters: `FAILED`
   ("scanned PDFs are not supported").
4. Ask the LLM for a summary and 5 questions, up to 3 attempts with 1 s and 3 s
   back-off. The text is capped at 18,000 characters, taken from the start of every page of a long lecture, and wrapped as untrusted. The limit includes the course background (`_shared/course-context.ts`): course name, syllabus (1,500) and earlier `READY` lecture titles and summaries of that course (1,500).
5. `validate-doc.ts` accepts the result or the document ends `FAILED`. On
   success the text of each page is saved (ADR 0009), the row becomes `READY` and a trigger writes a `DOCUMENT_READY`
   notification.
6. The client polls the document until it is terminal, then shows the summary
   and quiz. A `PROCESSING` row older than 5 minutes is shown as failed and can
   be retried.
7. The student takes the quiz; the attempt is stored in `quiz_attempts`, where the
   database calculates the score.

```mermaid
sequenceDiagram
    actor S as Student
    participant C as Expo client
    participant St as Storage (lectures)
    participant P as process-document
    participant DB as Postgres
    participant L as LLM API
    S->>C: pick PDF and course
    C->>St: upload file
    C->>DB: insert document (PROCESSING)
    C->>P: invoke (user JWT)
    P->>DB: check owner, 20/day limit, claim row
    P-->>C: 202 document_id
    Note over P: background work after the response
    P->>St: download, check size and file content
    P->>P: extract text (unpdf)
    loop up to 3 attempts, back-off 1 s then 3 s
        P->>L: summary and 5 questions
        L-->>P: JSON
        P->>P: validate-doc.ts
    end
    P->>DB: status READY or FAILED
    Note over DB: trigger writes DOCUMENT_READY notification
    C->>DB: poll until READY or FAILED
    C-->>S: summary and quiz
    S->>C: submit answers
    C->>DB: insert quiz_attempts
```

## 6. The AI-assisted components

The LLM is called only from Edge Functions, through an
OpenAI-compatible `chat/completions` call configured by `LLM_BASE_URL`,
`LLM_API_KEY` and `LLM_MODEL` (Groq `openai/gpt-oss-120b`):

- **Study plans** (`generate-plan`, ADR 0007): the LLM proposes sessions, fixed
  rules decide whether they are accepted.
- **Recordings** (`process-recording`, ADR 0013): Groq Whisper writes the transcript; the summary and quiz then
  use at most 18,000 characters taken evenly across it. Audio is deleted once the transcript is saved.
- **Summary and quiz** (`process-document`, ADR 0008): runs after the `202`,
  never in the request path.
- **Flashcards** (`generate-flashcards`, ADR 0010): on request, inside the request path.
- **Quiz explanations** (`explain-answer`, ADR 0011): on request, cached.
- **Lecture chat** (`ask-lecture`, ADR 0012): per question, nothing stored.
- **Academic Copilot** (`ask-copilot`, ADR 0018): read-only, per question.
- **Task suggestions** (`suggest-tasks`, ADR 0014): drafts for the project owner.
- **Translation** (`translate-text`, ADR 0016): on request, cached.
- **Examples and definitions** (`study-notes`, ADR 0023): on request, cached.
- **Syllabus import** (`extract-deadlines`, ADR 0020): proposals only.
- **Mock exams** (`generate-exam`, `submit-exam`, ADR 0021): questions, and estimates for short answers.
- **Assignment steps** (`suggest-subtasks`, ADR 0022): drafts only.

LLM output is untrusted: parsed into a schema, rejected on any violation,
never executed. Lecture text is never logged. There is no shared adapter
module yet; each function holds its own `fetch` call. The adapter of ADR 0006
is the post-MVP shape.

### Groq rate limits

`openai/gpt-oss-120b`, from the team's Groq console on 2026-12-31. All users share them.

| Limit    | Per minute | Per day |
|----------|------------|---------|
| Requests | 10         | 100     |
| Tokens   | 8,000      | 200,000 |

- `process-document` sends at most 18,000 characters (`fitPages`), about 4,500 tokens at 4
  characters per token (an estimate). Longer lectures lose detail, and the team can process
  about one of them per minute.
- With the old cap of 60,000 characters, generated PDFs of 20 pages (35,691 characters) and 40
  pages ended `FAILED` on 2026-12-31; 8 pages (14,278) ended `READY` (#89). With the new cap, deployed on
  2026-12-31, the 20-page and 40-page PDFs both ended `READY` (4.4 s and 3.1 s).
- The per-user limit of 20 runs a day does not protect the shared quota: 5 users at
  that limit would use all 100 daily requests.

## 7. Interface (Edge Functions and tables)

There is no REST API. The client uses `supabase-js` against tables (limited by
RLS) and these functions, all `POST` with the user's JWT (except `send-push`, which
the database calls with `PUSH_SECRET`):

| Function | Body | Success | Errors |
| --- | --- | --- | --- |
| `generate-plan` | `exam_ids`, `weekly_hours`, `tz_offset_minutes`, `day_start_hour`, `day_end_hour`, `topics?`, `rebalance?` | `200 { sessions }` | `NoUpcomingExams` 422, `NothingToRebalance` 422, `PlanGenerationFailed` 502, `PlanChanged` 409, `RateLimited` 429 |
| `reschedule-session` | `session_id`, `starts_at`, window, `weekly_hours?` | `200 { starts_at }` | `RescheduleRejected` 422 with `reason`, `NotFound` 404 |
| `process-document` | `document_id` | `202 { document_id }` | `AlreadyProcessing` 409, `RateLimited` 429, `NotFound` 404 |
| `process-recording` | `document_id` | `202 { document_id }` | `AlreadyProcessing` 409, `RateLimited` 429, `NotFound` 404, `NotARecording` 400 |
| `generate-flashcards` | `document_id` | `200 { created }` | `NotReady` 409, `RateLimited` 429, `GenerationFailed` 502, `NotFound` 404 |
| `explain-answer` | `document_id`, `question_index` | `200 { explanation }` | `RateLimited` 429, `GenerationFailed` 502, `NotFound` 404 |
| `ask-lecture` | `document_id`, `question`, `history?` | `200 { covered, answer, pages }` | `NotReady` 409, `RateLimited` 429, `GenerationFailed` 502, `NotFound` 404 |
| `ask-copilot` | `question`, `tz_offset_minutes?` | `200 { answer, refs }` | `NothingToStudy` 422, `RateLimited` 429, `GenerationFailed` 502 |
| `suggest-tasks` | `project_id`, `goal?` | `200 { tasks }` | `TooFewMembers`, `DeadlinePassed` 409, `RateLimited` 429, `NotFound` 404 |
| `extract-deadlines` | `course_id` | `200 { items }` | `NoSyllabus` 409, `RateLimited` 429, `NotFound` 404, `GenerationFailed` 502 |
| `translate-text` | `document_id`, `language`, `question_index?` | `200 { translation }` | `RateLimited` 429, `GenerationFailed` 502, `NotFound` 404 |
| `study-notes` | `document_id` | `200 { examples, definitions }` | `RateLimited` 429, `GenerationFailed` 502, `NotFound` 404 |
| `generate-exam` | `course_id` | `200` questions without answers | `NotReady` 409, `RateLimited` 429, `GenerationFailed` 502, `NotFound` 404 |
| `submit-exam` | `exam_id`, `answers` | `200 { score, total, report }` | `RateLimited` 429, `GenerationFailed` 502, `NotFound` 404 |
| `suggest-subtasks` | `item_id`, `description` | `200 { steps }` | `NotAssignment` 409, `PastDue` 409, `RateLimited` 429, `GenerationFailed` 502, `NotFound` 404 |
| `send-push` | header `x-push-secret` | `200 { sent }` | `Unauthorized` 401 |

A provider rate limit answers `ProviderBusy` 503 and gives the daily allowance back (a lecture
or recording ends `FAILED` with that reason).

The user-facing functions also return `Unauthorized` 401, `MethodNotAllowed` 405, `DbError` 500
and 400 with a message for bad input; those that call the LLM return
`LlmNotConfigured` 500. The Lab 5 `{ error: { code, message } }` shape is not
used; errors are `{ "error": "<Code>" }`.

## 8. Differences from Lab 5 and the post-MVP design

The accepted Lab 5 design (ADRs 0002 to 0006) is: Next.js client, Express REST
API with JWT auth, feature modules over a repository layer, PostgreSQL, a job
table with a Node worker, local file storage, an AI service adapter, and a
notification scheduler. It remains the target if the MVP outgrows Supabase.

| Lab 5 element (figures 1 to 4) | Built MVP |
| --- | --- |
| Next.js web client | Expo client (also runs in the browser) |
| Express API layer, JWT, bcrypt | Supabase Auth and RLS; Edge Functions for privileged work |
| Feature modules and repository layer | Direct `supabase-js` calls from screens; rules live in RLS, SQL functions and `_shared/` validators |
| Job queue and Node worker | `EdgeRuntime.waitUntil` in `process-document`; run bounded by the platform time limit |
| Pdf Parser, AI Service as separate components | `unpdf` and a `fetch` call inside the functions |
| Local-disk storage behind an interface | Supabase Storage bucket |
| Algorithmic study plan, `SchedulingStrategy` and its three strategies | A strategy type with an LLM (default) and a rule-based planner, both validated (ADR 0015) |
| `AcademicItemFactory`, `AcademicItem` hierarchy | One `items` table with a `type` column |
| Notification scheduler, Observer events | DB triggers and `pg_cron` |
| Email / push in the architecture figure | In-app only |
| REST list (`POST /study-plans`, `GET /documents/{id}/results`, and so on) | Not built; see §7 |

### Lab 5 figures

The figures below are the Lab 5 exports (source: `assignments/Lab5.docx`).
They describe the post-MVP design, not this build. Where a figure disagrees
with this document, this document wins. The as-built diagrams are the mermaid
diagrams in §2 (components), §4 (data model) and §5 (the two flows).

| Figure | Shows | Where the MVP differs |
| --- | --- | --- |
| [Figure 1](figure-1-architecture.png) | Component / architecture | Next.js, Express, worker, local storage and email/push are not built (see the table above). |
| [Figure 2a](figure-2a-class-academic.png) | Classes: academic items and study plans | No `StudyPlan`, `AcademicItemFactory` or `AcademicItem` hierarchy; no `semester`; no `getReadiness()`. |
| [Figure 2b](figure-2b-class-lectures-groups.png) | Classes: lectures and group projects | `Summary`, `Quiz`, `Question` are columns on `documents`; no `semester` or `difficulty`. |
| [Figure 3](figure-3-sequence-study-plan.png) | UC-2 generate study plan | The LLM plus validator replaces the strategy; `generate-plan` replaces `POST /study-plans`; `NoUpcomingExams` is 422, not 400. See §5. |
| [Figure 4](figure-4-sequence-lecture-pdf.png) | UC-5 upload PDF, summary + quiz | No queue, worker or separate parser; the file is stored before it is validated. Limits, 202 and retries are as drawn. See §5. |

**Figure 1. Component / architecture (Lab 5 design)**

![Figure 1: component and architecture diagram](figure-1-architecture.png)

**Figure 2a. Classes: academic items and study plans**

![Figure 2a: class diagram for academic items and study plans](figure-2a-class-academic.png)

**Figure 2b. Classes: lectures and group projects**

![Figure 2b: class diagram for lectures and group projects](figure-2b-class-lectures-groups.png)

**Figure 3. Sequence: generate a study plan (UC-2)**

![Figure 3: sequence diagram for generating a study plan](figure-3-sequence-study-plan.png)

**Figure 4. Sequence: upload a lecture PDF (UC-5)**

![Figure 4: sequence diagram for uploading a lecture PDF](figure-4-sequence-lecture-pdf.png)

## 9. Known trade-offs

- No server to run, and authorization is in the database. The cost is
  vendor lock-in to Supabase and business rules split between SQL and Edge
  Functions.
- The client reads and writes tables directly, so "API layer only" and
  "repository layer only" are not enforced in the MVP. RLS and function checks
  replace them.
- Plan generation is non-deterministic and costs money; the validator bounds the
  risk. `generate-plan` allows 20 runs per student per rolling 24 h, counted in `plan_jobs` by `claim_plan_run` (NFR-12).
- A processing run must finish inside the Edge Function wall-clock limit; a
  PDF that needs more would need the worker back (ADR 0008).
- Deadline reminders need the `pg_cron` extension enabled by hand.
- Native store releases, LMS, chat between students, OCR and email stay out of v1. AI lecture chat (#108) and offline reading (#121) were added after the MVP; push (#118) is planned, not built.
- Offline reading: the app keeps opened summaries and flashcards in device storage (cleared on logout), and `public/sw.js` caches the web app's own files only.
