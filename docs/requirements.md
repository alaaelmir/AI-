# Requirements

> SRS of record for the AI-Powered Student Companion. Lab 2/3 is not in this
> repo; this file is the authoritative requirements list. FR-1 to FR-6 match
> Lab 5. Priorities use MoSCoW. Closed decisions are recorded here and in
> `docs/decisions/`.
>
> **Baseline and as built.** The requirement text keeps the Lab 5 numbering.
> Where the built MVP differs from Lab 5, the text says so and names the ADR
> (0007 for the stack and study plans, 0008 for lecture PDFs). §12 lists, per
> requirement, what the code in `src/` and `supabase/` does (checked against the
> code on 2026-11-02; the app was not run for that check).

## 1. Purpose and scope

University students juggle courses, deadlines, exams, lecture material and group
projects across many tools. The Student Companion is an application that puts
these in one place: students track academic work, generate study plans from
upcoming exams, and turn lecture PDFs into LLM-produced summaries and quizzes.
The client is an Expo (React Native) app that also runs in a browser.

**In scope (v1):** accounts, academic tracking, LLM-generated and rule-checked
study plans, PDF summaries/quizzes, group-project tasks, dashboard, in-app
notifications.

**MVP (as built):** FR-6, FR-1 (including in-app deadline reminders), FR-2
(generate, view by day, mark done, reschedule, rebalance), FR-3 (upload, summary,
quiz, retry, delete, export), FR-4 (group projects and tasks), FR-5
(dashboard), and in-app notifications. See §11 and §12.

**Out of scope (v1):** store releases of native mobile apps, LMS integration,
real-time chat between students, OCR for scanned PDFs, email delivery.

**Added after the MVP:** AI chat about a lecture (#108, FR-3.17) and study
rewards (#116, FR-8), emergency study mode (#110, FR-2.14), mock exams (#109, FR-3.22). Grade calculator (#127, FR-1.11), assignment steps (#111, FR-1.12), sharing (#124, FR-3.23), performance analytics (#119, FR-5.7), dark mode (#125, NFR-14). Voice recordings to notes (#113, FR-3.20, FR-3.21).

**Built after the MVP, not yet tried on a phone:** push notifications in the Android app (#118, #193).

**Also added after the MVP:** read-only offline study material (#121, FR-9).

## 2. Users and roles

| Role | Description |
| --- | --- |
| Student | Registered user. Manages own courses, plans, documents. Can be member of group projects. |
| Group member | A Student who belongs to a group project; can view the project, create tasks, and update tasks assigned to them. |
| Project owner | The Student who created a group project; can add/remove members and assign tasks. Also a member. |
| System | Non-human actors. As built there is no worker or scheduler process: the `generate-plan`, `process-document` and `reschedule-session` Edge Functions run on request, and a `pg_cron` job creates deadline notifications every 15 minutes. |

There is no admin role in v1. Courses are **private to the student who created
them** (not a shared university catalog). A group project may optionally link
to one of the owner's courses.

## 3. Functional requirements

### FR-6 Authentication and accounts (Must) — MVP

| ID | Requirement |
| --- | --- |
| FR-6.1 | A visitor can register with email, name and password. |
| FR-6.2 | The system rejects duplicate emails and passwords shorter than 8 characters. |
| FR-6.3 | A student can log in and out and stays signed in through a short-lived access token and a refresh token. The app accepts the Supabase Auth defaults (#194): an access token lasts **1 hour**; a refresh token has no expiry, is replaced each time it is used (10-second reuse interval), and the session ends on log-out. The Lab 5 values of 15 minutes and 7 days are not used: limiting how long a session lasts needs the Supabase Pro plan. |
| FR-6.4 | Passwords are stored only as salted hashes, by Supabase Auth. The app has no password-storage code. |
| FR-6.5 | A student can view and update their profile (name; email change is out of v1). |
| FR-6.6 | A student can access only their own data and group projects they belong to. |

### FR-1 Academic management (Must) — MVP

| ID | Requirement |
| --- | --- |
| FR-1.1 | A student can create, edit, archive and list courses (code, name) and optionally set a professor, a description and a semester (free text such as `Fall 2026`, up to 40 characters) and a syllabus (typed or pasted text, up to 4000 characters). |
| FR-1.2 | A student can create, edit, delete assignments (title, due date, weight, estimated hours) under a course. |
| FR-1.3 | A student can create, edit, delete exams (title, date, duration minutes, topics) under a course. |
| FR-1.4 | A student can mark an assignment or exam complete; the system shows status (`OPEN` / `DONE`), overdue flag and days remaining. |
| FR-1.5 | A student can log hours worked on an assignment. |
| FR-1.6 | A student can list upcoming `OPEN` items across their courses, sorted by due date. |
| FR-1.7 | The system creates an in-app notification when an open item is due within the next 24 hours (Should). |
| FR-1.8 | A student can download unfinished study sessions, open deadlines and their open group tasks as a calendar file (`.ics`) (Could). |
| FR-1.9 | Each open exam shows a readiness score: 60% finished study minutes out of those planned for the exam, plus 40% the mean latest quiz score over the course's ready lectures (a quiz not taken counts as 0). With fewer than 3 planned sessions or no quiz taken in the course, it says there is not enough data and what is missing. Lectures belong to a course, so exams of one course share the quiz part. (Could) |
| FR-1.10 | A student can have exams and assignments proposed from a course syllabus, edit them and save the ones they want. A date or weight is filled in only when the quoted syllabus line states it in full. Nothing is saved before the student confirms, an item with the same course, type and title is not added twice, and a run counts against the FR-3.12 limit. (Could) |
| FR-1.11 | A student can enter a grade (0 to 100) on an exam or assignment and a target course grade. The course shows the current grade and what is needed on the remaining weighted work, or that the target is reached or out of reach. Weights need not add up to 100. (Could) |
| FR-1.12 | A student can have 2 to 8 dated steps proposed for an assignment, edit them and save them. No step is dated after the assignment, nothing is saved before the student confirms, and a run counts against the FR-3.12 limit. (Could) |

### FR-2 Study plan generation (Must) — MVP

Study plans are proposed by an LLM and accepted only if deterministic rules pass
(ADR 0007). Lab 5 specified an algorithmic `SchedulingStrategy` (ADR 0004); a
rule-based strategy can now be chosen instead of the LLM (FR-2.8, ADR 0015).

| ID | Requirement |
| --- | --- |
| FR-2.1 | A student can select upcoming exams they own and enter their availability: weekly study hours (the app asks for 1 to 80; the server accepts above 0 up to 80) and one daily study window of whole hours at least 2 hours long (default 8 to 22, local time). Optional topics (up to 500 characters). The client sends its time-zone offset. |
| FR-2.2 | The system generates a study plan of dated sessions (topic, start, duration) covering the selected exams before their dates. |
| FR-2.3 | If none of the selected exams exist, are owned by the student, or are still upcoming, the system returns `NoUpcomingExams` and creates no plan. |
| FR-2.4 | Sessions never fall outside the daily window and never end after the exam's due date. |
| FR-2.5 | A student can view the plan by day as a list or a week, and filter the list by status (to do, done, all) and course. |
| FR-2.6 | A student can mark a session done, or move an unfinished session to a new time. The move is checked on the server: in the future, ends before the exam, inside the daily window, no overlap with other sessions, at most the daily limit (3 hours, or 5 in emergency study mode, FR-2.14) and, when the client sends its weekly hours (the Plan screen does), no more than those hours that week. |
| FR-2.7 | A student can trigger a rebalance: the selected exams' unfinished sessions are regenerated over the time left. With nothing unfinished the system returns `NothingToRebalance`. (Should) |
| FR-2.8 | Scheduling strategy is replaceable without changing the client or API (Could): the LLM (default) or rules, chosen by the `PLAN_STRATEGY` secret (ADR 0015). |
| FR-2.9 | Plans are generated server-side by the `generate-plan` Edge Function through an OpenAI-compatible LLM API (Groq, `openai/gpt-oss-120b`). The client never calls the LLM and the LLM key is never in the app. |
| FR-2.10 | The whole plan is rejected, never repaired, if the LLM output is not valid JSON or if any session: is not for a selected upcoming exam, has an empty topic, lasts under 5 or over 480 minutes, starts in the past, ends after its exam, falls outside the daily window, or overlaps another session; or if the plan has more than 60 sessions, more than the daily limit on one day (3 hours, or 5 under FR-2.14), or more than the weekly hours in one calendar week (Monday to Sunday). Logic: `supabase/functions/_shared/validate.ts`. |
| FR-2.11 | The function makes up to 2 attempts. If none passes it returns `PlanGenerationFailed` and changes nothing. A passing plan replaces the student's unfinished sessions for those exams in one database transaction (`replace_study_sessions`); completed sessions are kept as history. If the unfinished sessions changed meanwhile (for example a parallel request) it returns `PlanChanged` and writes nothing. |
| FR-2.12 | Each student is limited to **20** `generate-plan` runs (generate and rebalance together) per rolling 24 hours (NFR-12). Each run is recorded in `plan_jobs` before the count is taken, inside one locked database call (`claim_plan_run`), so parallel requests cannot slip past the limit. Over the limit the function returns `RateLimited` and does not call the LLM. Refused calls, and requests rejected by the input checks before the LLM step, do not use up quota. The Plan screen shows a daily-limit message. |
| FR-2.13 | A student can add and remove weekly busy times (name, weekday, start, end). Generated, rebalanced and moved sessions never overlap one, and busy time does not count toward the daily or weekly study limits. Existing sessions that clash are marked, not moved. (Should) |
| FR-2.14 | A student can turn on an emergency study mode. Planning and moving sessions then allow 5 hours a day instead of 3 and keep at least 10 minutes between sessions. The study window still applies. (Could) |

### FR-3 Lecture assistance (Must) — MVP

The LLM is used here and for study plans (FR-2). Processing runs in the
`process-document` Edge Function, not in a separate worker (ADR 0008).

| ID | Requirement |
| --- | --- |
| FR-3.1 | A student can upload a lecture file to a course they own: PDF, Word (`.docx`, `.doc`), PowerPoint (`.pptx`, `.ppt`), plain text or Markdown. |
| FR-3.2 | There is no page limit. A file is at most **25 MB** (configurable, ceiling 50 MB set by the storage bucket). The bucket rejects other types; the function re-checks the size and the content of the file, and stores the text of every page, slide or section (ADR 0024). |
| FR-3.3 | Upload returns immediately; the function answers `202 Accepted` with the document ID and finishes the work in the background. |
| FR-3.4 | Document status is one of `PROCESSING`, `READY`, `FAILED`, and is visible to the student. |
| FR-3.5 | On success the system produces one summary and one quiz of **5** multiple-choice questions (4 distinct options, one correct). |
| FR-3.6 | A file that cannot be read (damaged, password protected, or under 200 characters of text, as a scan is) ends as `FAILED` with a student-visible reason. OCR is out of v1. |
| FR-3.7 | LLM timeouts/errors are retried with back-off (1 s, then 3 s) up to 3 attempts, then `FAILED`. A student can retry a failed document. |
| FR-3.8 | Malformed LLM output is rejected by schema validation (`validate-doc.ts`) and treated as a failure, never shown as a result. |
| FR-3.9 | A student can take the quiz, submit answers and see the score and correct answers. Attempts are stored. |
| FR-3.10 | A student can export a summary as Markdown or plain text (Could). |
| FR-3.11 | A student can delete a document, its file, and its generated results. |
| FR-3.13 | The system stores the text of each page of a processed lecture, readable only by its owner and deleted with the document. A lecture processed earlier is filled in when its owner opens it. |
| FR-3.12 | Each student is limited to **20** document-processing runs per rolling 24 hours (NFR-12). Runs are counted in `document_jobs`, which survives document deletion, so deleting and re-uploading does not reset the limit. Over the limit the function returns `RateLimited`. |
| FR-3.14 | A student can make flashcards from a `READY` lecture, once per lecture, and reword or delete any card. A generation counts against the FR-3.12 limit. |
| FR-3.15 | A student studies due cards and marks each known or not. A missed card is due again at once; each correct answer in a row waits 1, 3, 7, 14, then 30 days. |
| FR-3.16 | After submitting a quiz, a student can ask why the correct answer of a wrongly answered question is correct. The explanation is cached per question; making a new one counts against the FR-3.12 limit. |
| FR-3.17 | A student can ask questions about a `READY` lecture. The lecture summary and matching pages (a part of every page if none match) are sent to the model, an answer cites the pages it used (none if it came from the summary) or says the lecture does not cover the question, and each student has **10** questions per rolling 24 hours. The conversation is not stored. |
| FR-3.18 | The summary and quiz are written with background from the same course: its name, its syllabus, and the titles and summaries of earlier `READY` lectures, newest first. The background is size-capped inside the text limit (NFR-12), and the summary and quiz stay about the new lecture. (Could) |
| FR-3.19 | Each new quiz question has a topic. A course lists its weak topics, under 60% correct over at least 3 answers, counting only the latest attempt of each lecture, with the lectures to revise. Quizzes made before topics are not counted. (Could) |
| FR-3.20 | A student can record a lecture in the web app or upload an audio file (flac, mp3, mp4, m4a, ogg, wav or webm), at most **30 minutes and 25 MB**, after confirming that the lecturer and the people recorded agreed. The recording is transcribed and then gets a summary, quiz and chat like a PDF. A summary of a long transcript is made from parts of it, and the screen says so. |
| FR-3.21 | A student can have at most 2 recordings transcribed per rolling 24 hours, with 3 attempts each; processing also counts against the FR-3.12 limit. The audio is deleted as soon as the transcript is saved, and with the recording if the student deletes it first (ADR 0013). |
| FR-3.22 | A student can make a mock exam of 6 to 8 multiple-choice, true/false and short questions from the `READY` lectures of a course, or of all courses. Answers stay hidden until the attempt is submitted; the result is stored, and marks for short answers are shown as estimates. Making an exam and marking short answers share a limit of **5** runs per rolling 24 hours. (Could) |
| FR-3.23 | A student can share a `READY` lecture with another account by email. The recipient reads its summary, quiz and flashcards, never the original file. The owner sees who has access and can revoke it. (Could) |
| FR-3.24 | A student can ask for the examples and definitions of a `READY` lecture they own. They are written from the lecture's page text, saved, shown as sections of the summary when present, and each new request counts against the FR-3.12 limit. (Could) |

### FR-9 Offline reading (Could), added after the MVP

| ID | Requirement |
| --- | --- |
| FR-9.1 | The summary and flashcards of a lecture the student opened are kept on the device and can be read without a connection. Nothing can be changed offline. |
| FR-9.2 | The app shows that it is offline. |
| FR-9.3 | Logging out, or signing in to another account, deletes the saved copies. |
| FR-9.4 | Web: after one online visit the app opens without a connection (service worker). Only the app's own files are cached there, never data from Supabase. Private windows and cleared browser data lose the copies. |

### FR-10 Focus and study rooms (Could), added after the MVP

| ID | Requirement |
| --- | --- |
| FR-10.1 | A student runs a focus timer with a chosen focus length, break length, number of rounds and an optional objective. Time is computed from the clock, so a background tab or a closed screen does not change it. |
| FR-10.2 | Finished or stopped sessions of at least one minute are saved, visible only to their owner, with totals for today and this week. |
| FR-10.5 | A student can run a focus timer for an open assignment; the saved focus time is added to that assignment’s logged hours, once. |
| FR-10.3 | A student creates a study room and invites classmates by email. Only members see it. Members share goals they can add and tick. |
| FR-10.4 | Any member starts, pauses or stops one timer for the room; every member sees the same time. |

### FR-4 Group projects (Should) — MVP

| ID | Requirement |
| --- | --- |
| FR-4.1 | A student can create a group project (title, deadline), optionally linked to one of their courses. The creator becomes owner and first member. |
| FR-4.2 | The owner can add members by registered email and remove them. Tasks cannot be created until the project has at least two members. Removing a member unassigns their tasks. The owner cannot remove themselves. |
| FR-4.3 | Members can create tasks (description, due date) and assign each to at most one member. |
| FR-4.4 | The assignee or owner can update task status (`TODO`, `IN_PROGRESS`, `DONE`). |
| FR-4.5 | The system computes project progress as `DONE` tasks / total tasks (0% if none). |
| FR-4.8 | The owner can get suggested tasks and due dates, and edits and confirms them before anything is saved. A suggestion counts against the FR-3.12 limit. |
| FR-4.6 | An assignee receives an in-app notification when another member assigns a task to them. |
| FR-4.7 | The owner can delete a task or the whole project; deleting a project removes its members and tasks. |
| FR-4.9 | The owner can reassign a task that is not done to another member or to nobody. |
| FR-4.10 | Each member's done, open and overdue task counts are shown, and overdue tasks are marked. |

### FR-5 Dashboard (Should) — MVP

| ID | Requirement |
| --- | --- |
| FR-5.1 | The dashboard shows upcoming deadlines for the next **7** days. |
| FR-5.2 | It shows workload (sum of study-session hours in the current week, plus remaining estimated hours on `OPEN` assignments) and completion progress (done vs open academic items). |
| FR-5.3 | It shows today's study sessions and group tasks assigned to the student. |
| FR-5.4 | It highlights overdue `OPEN` items. |
| FR-5.5 | A "Study today" list shows at most five entries with the reason for each: today's unfinished study sessions, then overdue items (two, or more if places are left over), then the most urgent exams and assignments due within 14 days (by due date, weight and remaining hours). Rules only, no LLM. |
| FR-5.6 | A student can ask what to study. The answer uses only their open deadlines, sessions and latest quiz scores, names what it relied on, changes nothing and is limited to 10 questions per rolling 24 hours. |
| FR-5.7 | The dashboard shows study hours for the last six weeks (done sessions and completed focus timers), the latest quiz score per lecture and their average, progress per course, and weak topics (FR-3.19). (Could) |

### FR-8 Study rewards (Could), added after the MVP

| ID | Requirement |
| --- | --- |
| FR-8.1 | A student earns XP for finishing a study session (10), an assignment or exam (20), a group task assigned to them (15) and the first quiz attempt on a lecture (10). Only the database awards points, once per event. Work finished before the feature, or created already finished, earns nothing. |
| FR-8.2 | The dashboard shows total XP, the streak (days in a row with points), progress to a weekly goal (Monday to Sunday, default 100 XP, 10 to 1000) and badges. |
| FR-8.3 | A student can switch rewards off. While off, nothing is shown and no points are recorded. |

### FR-7 Notifications (Should) — MVP

In Lab 5 notifications appeared only inside FR-1.7, FR-4.6 and the document
flow. They are listed here because the app has an Alerts tab for them.

| ID | Requirement |
| --- | --- |
| FR-7.1 | A student can see their notifications (`DEADLINE`, `TASK_ASSIGNED`, `DOCUMENT_READY`, `EXAM_SOON`, `MISSED_SESSION`, `BEHIND`) with an unread count, and mark them read. |
| FR-7.2 | A student receives a `DOCUMENT_READY` notification when a document first becomes `READY`. |
| FR-7.3 | The same event never notifies the same student twice. Clients cannot create notifications; only database triggers and the deadline scan can. |
| FR-7.4 | A student is reminded once of an open exam 1 to 3 days away, and once of a study session that ended unfinished in the last 24 hours. |
| FR-7.5 | A student with 3 or more unfinished study sessions in the last 7 days, or 2 or more overdue items, is told they are falling behind, at most once a week (UTC). |
| FR-7.6 | A student can switch each notification type off; no notification of that type is then created. |
| FR-7.7 | (Could) A student can turn phone notifications on in the Android app. The app asks for permission then, and stores the device token for that account only; signing out removes it. |
| FR-7.8 | (Could) While the app is closed, a new notification is pushed to the student's registered phones with generic text: no course, title or name (ADR 0017). |

## 4. Use cases (key)

| ID | Use case | FR | Priority | Slice |
| --- | --- | --- | --- | --- |
| UC-1 | Register and log in | FR-6 | Must | MVP |
| UC-2 | Generate study plan for upcoming exams | FR-2 | Must | MVP |
| UC-3 | Add course, assignment or exam | FR-1 | Must | MVP |
| UC-4 | View dashboard | FR-5 | Should | MVP |
| UC-5 | Upload lecture PDF and generate summary and quiz | FR-3 | Must | MVP |
| UC-6 | Take quiz | FR-3 | Must | MVP |
| UC-7 | Create group project and assign tasks | FR-4 | Should | MVP |

Flows for UC-2 and UC-5 are in [architecture.md](architecture.md) and the
sequence diagrams in `docs/`. Those diagrams show the Lab 5 Express and worker
design; the flows as built are in ADR 0007 and ADR 0008.

## 5. Non-functional requirements

| ID | Category | Requirement |
| --- | --- | --- |
| NFR-1 | Performance | Standard reads respond within 500 ms at the 95th percentile at expected load (~100 concurrent users). |
| NFR-2 | Performance | Upload requests return within 2 s regardless of PDF processing time. |
| NFR-3 | Performance | A typical 20-page PDF reaches `READY` or `FAILED` within 2 minutes. |
| NFR-4 | Security | All traffic over HTTPS in deployed environments; passwords hashed by Supabase Auth; sessions use short-lived tokens (FR-6.3). |
| NFR-5 | Security | All inputs validated; per-user authorization on every table (row-level security) and every Edge Function. |
| NFR-6 | Security | Secrets live in environment variables or Edge Function secrets, never in the repo. The app holds only the Supabase URL and anon key. |
| NFR-7 | Privacy | Lecture content and student-typed exam and course data are sent only to the configured LLM provider, are not logged in full, and lecture content is deleted when the student deletes the document. Review the chosen provider's retention terms before first production use. |
| NFR-8 | Reliability | Failed jobs never leave a document stuck in `PROCESSING`; each run ends `READY` or `FAILED`. A run killed by the platform time limit is shown as failed after 5 minutes and can be retried. |
| NFR-9 | Portability | LLM provider swappable by changing `LLM_BASE_URL`, `LLM_API_KEY` and `LLM_MODEL`. |
| NFR-10 | Usability | Core flows (add item, generate plan, upload PDF) usable on desktop and phone browsers; WCAG 2.1 AA as a target (Could). |
| NFR-11 | Maintainability | Authorization rules live in the database (RLS and security-definer functions); LLM output is validated in `_shared/` modules; new features include tests. |
| NFR-12 | Cost | LLM spend bounded by FR-3.12 and FR-2.12 (20 runs/user/day each), an 18,000-character cap on text sent to the model (a longer lecture is sampled from across it, ADR 0024). |
| NFR-13 | Availability | Best-effort for a student project; no formal SLA. |
| NFR-14 | Usability | Light and dark themes, chosen in Profile and remembered on the device. Text and background colours come from one theme. |

## 6. Data requirements

As built, persistence is Supabase Postgres, every table protected by row-level
security. Tables: `courses`, `items` (`type` = `exam` or `assignment`),
`study_sessions`, `documents`, `document_pages`, `quiz_attempts`, `document_jobs`, `profiles`,
`group_projects`, `project_members`, `tasks`, `notifications`, `reward_settings`, `xp_events`, `notification_settings`, `busy_times`, `flashcards` and their reviews, quiz explanations, translations, chat and copilot question counters, `focus_logs`, study rooms, `recording_runs`, mock exam tables, `push_tokens`, `assignment_subtasks` and `material_shares`. Lab 5's
`StudyPlan` and `ProcessingJob` entities are not tables: a plan is the set of a
student's sessions, and job state lives on `documents` and `document_jobs`.
Lecture PDFs are in the private `lectures` Storage bucket under `<user_id>/`.
The Lab 5 model is in [architecture.md §4](architecture.md).

Enums used everywhere (API, DB, UI):

| Enum | Values |
| --- | --- |
| Academic item status | `OPEN`, `DONE` (stored as the boolean `items.done`) |
| Document status | `PROCESSING`, `READY`, `FAILED` |
| Task status | `TODO`, `IN_PROGRESS`, `DONE` |
| Notification type | `DEADLINE`, `TASK_ASSIGNED`, `DOCUMENT_READY`, `EXAM_SOON`, `MISSED_SESSION`, `BEHIND` |
| Notification state | `UNREAD`, `READ` |

The Edge Functions reply `{ "error": "<Code>" }` (a string; `RescheduleRejected`
adds a `reason`). Codes: `NoUpcomingExams` (422), `NothingToRebalance` (422),
`PlanGenerationFailed` (502), `PlanChanged` (409), `RescheduleRejected` (422),
`AlreadyProcessing` (409), `RateLimited` (429), `NotFound` (404), `Unauthorized`
(401), `LlmNotConfigured` (500), `DbError` (500) and `MethodNotAllowed` (405);
invalid input returns 400 with a message. The Lab 5 `{ error: { code, message } }`
object is not used.

## 7. External interfaces

| System | Purpose | As built |
| --- | --- | --- |
| LLM API | Study plans, lecture summaries and quizzes | OpenAI-compatible HTTP API; Groq `openai/gpt-oss-120b`; set by `LLM_BASE_URL`, `LLM_API_KEY`, `LLM_MODEL` as Edge Function secrets |
| Transcription API | Lecture recordings | Groq Whisper, `TRANSCRIBE_MODEL` |
| Supabase Auth | Accounts and sessions | Email and password |
| Supabase Storage | Lecture PDFs | Private `lectures` bucket (PDF, Word, PowerPoint, text; 50 MB ceiling), `recordings` bucket (audio, 25 MB) and `avatars` bucket (jpg, png, webp, 2 MB), per-user folder policies |
| Supabase Postgres | Persistence | Row-level security; migrations `0001` to `0039` (no `0024`) in `supabase/migrations/` |
| Supabase Edge Functions | LLM and privileged work | One folder each in `supabase/functions/`; see [architecture.md](architecture.md) |
| `pg_cron` | Deadline reminders | Scans every 15 minutes (migration `0007`; the extension must be enabled) |
| Notifications | Reminders | In-app `notifications` rows; no email in v1; push in the Android app after the MVP (#193) |

There is no Express API, Node worker, job queue, local-disk storage or Redis.

## 8. Constraints and assumptions

- One-semester timeline, team of three, Scrum with two-week sprints.
- Stack: TypeScript, Expo (React Native) client, Supabase (Postgres, Auth,
  Storage, Edge Functions). ADR 0007 supersedes the client and backend choices
  of ADR 0003 and the plan approach of ADR 0004; ADR 0008 supersedes ADR 0005 for
  PDF jobs and storage. ADR 0002 (layered modular monolith), 0005 and 0003 remain
  as the post-MVP design. Lab 5 Step 1 rejected a BaaS-only design; ADR 0007
  reverses that.
- Students have a modern browser and internet access.
- Lecture PDFs contain extractable text; scanned PDFs fail with a visible reason.
- LLM output quality varies; plans, summaries and quizzes are study aids, not authoritative.
- Study-plan quality depends on exam topics and availability the student enters.
- A processing run is bounded by the Edge Function time limit (ADR 0008).

## 9. Closed questions (were open; now decided)

| # | Question | Decision |
| --- | --- | --- |
| 1 | Is the LLM involved in study-plan scheduling? | **Yes, in the built MVP.** An LLM proposes the plan and fixed rules validate it (FR-2.9 to FR-2.11). Lab 5 said no (`SchedulingStrategy`, ADR 0004); that is now the later replacement. ADR 0007. |
| 2 | Upload limits and OCR? | Was PDF only, 10 MB, 40 pages. Now several formats, no page limit, 25 MB (ADR 0024). No OCR. |
| 3 | Group-project roles? | Owner adds/removes members; members create tasks; assignee or owner updates status. FR-4. |
| 4 | Reminder channel? | In-app notifications in v1. Push added after the MVP for Android (#193); email deferred. |
| 5 | Which LLM provider? | Groq through an OpenAI-compatible API, configured by environment. ADR 0006 (adapter idea) and ADR 0007. |
| 6 | Map to Lab 2/3 SRS? | This file **is** the SRS of record. If a Lab 2/3 document appears, map IDs here rather than forking a second list. |

## 10. Traceability

| FR | Module as built | Use case | Slice |
| --- | --- | --- | --- |
| FR-1 | Courses and Upcoming screens, `courses` / `items` tables | UC-3 | MVP |
| FR-2 | Plan screen, `generate-plan`, `reschedule-session`, `_shared/validate.ts` | UC-2 | MVP |
| FR-3 | Documents screens, `process-document`, `_shared/validate-doc.ts` | UC-5, UC-6 | MVP, including summary export (FR-3.10, Could) |
| FR-4 | Groups and Project screens, `group_projects` / `project_members` / `tasks` | UC-7 | MVP |
| FR-5 | Dashboard screen, `lib/dashboard.ts` | UC-4 | MVP |
| FR-6 | Auth and Profile screens, Supabase Auth | UC-1 | MVP |
| FR-7 | Alerts screen, `notifications` table, triggers, `pg_cron` | UC-1 to UC-7 | MVP |

## 11. MVP vs later

1. **MVP (built):** everything in §3 except the gaps in §12. Summary export (FR-3.10, Could) is built.
2. **Next:** a test script for the screens. (The deployment is done: CI/CD to Supabase and GitHub Pages, see `docs/setup.md`.)
3. **Could / later:** WCAG 2.1 AA, email, push (#118), OCR,
   the algorithmic scheduling strategy (earliest-deadline-first, balanced load,
   spaced repetition) as a replacement for the LLM planner (FR-2.8).

## 12. Implementation status (checked against the code on 2027-01-01)

Read from `src/` and `supabase/`, with `npm run typecheck` and `npm test` run on the same code.
The app was not run with a real account for this check, and no LLM or transcription call was made.
"Done" means the code exists and matches the requirement, not that it was tried by hand. Pure logic
and database rules have automated tests; screens and Edge Functions end to end mostly do not.
Update this section whenever a requirement is built.

Key: **Done** = implemented as written; **Partial** = built with the limits
noted; **Not built** = no code.

| ID | Status | What exists |
| --- | --- | --- |
| FR-6.1 | Done | Register with name, email and password. Supabase may require email confirmation before login. |
| FR-6.2 | Done | 8-character minimum checked in the app; duplicate emails handled by Supabase Auth. |
| FR-6.3 | Done | Log in and out; session handled by Supabase Auth with its default lifetimes, decided in #194. |
| FR-6.4 | Done (by Supabase) | No password code in the app. |
| FR-6.5 | Done | Profile tab updates the name; `profiles` follows it. |
| FR-6.6 | Done | Row-level security on every table; group data by membership. |
| FR-1.1 | Done | Add, edit, archive/unarchive, list courses (code, name, professor, description, semester). Semester is shown in the list and the course detail; migration 0011, 9 SQL assertions in `course_semester.sql`. The syllabus is edited in the course form and shown in the course detail; migration 0017, `course_syllabus.sql`. Summaries and quizzes use it (FR-3.18). |
| FR-1.2 | Done | Add, edit, delete assignments with weight and estimated hours. |
| FR-1.3 | Done | Add, edit, delete exams with duration and topics. |
| FR-1.4 | Done | Mark done/open; overdue and days left shown. |
| FR-1.5 | Done | Log hours on an item (0 to 24 per entry). |
| FR-1.6 | Done | Upcoming tab lists open items only, soonest due date first. Done items stay on the course page. Archived courses stay hidden. |
| FR-1.7 | Done | `create_deadline_notifications()` runs every 15 minutes via `pg_cron` (needs the extension enabled); skips archived courses. |
| FR-1.8 | Done | "Export calendar" on the Upcoming tab, web only. Sessions are timed (UTC), deadlines are all-day. One-time copy, not a subscription. Logic: `src/lib/ics.ts`. |
| FR-1.9 | Done | Shown on the Upcoming tab. Formula: `src/lib/readiness.ts`, tested in `readiness.test.ts`. |
| FR-1.10 | Done | `extract-deadlines`, "Import from syllabus" on the course screen, `lib/deadline-import.ts` (ADR 0020). |
| FR-1.11 | Done | Grade field on the Upcoming tab, "Grade needed" card on the course screen, `lib/grade.ts`, migration 0033, `item_grade.sql`. |
| FR-1.12 | Done | `suggest-subtasks`, "Break into steps" on the course screen, migration 0032, `assignment_subtasks.sql` (ADR 0022). Saved steps cannot be ticked off in the app. |
| FR-2.1 | Done | As specified (hours, window, topics, time-zone offset). |
| FR-2.2, FR-2.3 | Done | `NoUpcomingExams` returns 422 and creates nothing. |
| FR-2.4 | Done | Enforced by the validator. |
| FR-2.5 | Done | List grouped by local day with status and course filters, overdue count and collapsed finished days; week view. |
| FR-2.6 | Done | Mark done; reschedule through `reschedule-session` (clients cannot update `starts_at`, migration `0004`). |
| FR-2.7 | Done | "Rebalance remaining sessions" calls `generate-plan` with `rebalance`. |
| FR-2.8 | Done | `SchedulingStrategy` in `_shared/strategy.ts` with `llm-plan.ts` and `rule-plan.ts` (ADR 0015). |
| FR-2.9 to FR-2.11 | Done | As specified; `validate.test.ts` and `reschedule.test.ts` cover the rules. |
| FR-2.12 | Done | `plan_jobs` and `claim_plan_run` (migration 0010); `RateLimited` over 20 in 24 hours; 12 SQL assertions in `plan_jobs.sql`. |
| FR-2.13 | Done | "Busy times" on the Plan screen; `_shared/busy.ts`; migration 0021, `busy_times_rls.sql`. Times use the offset the device has when the plan is made, so a clock change can shift them by an hour. |
| FR-2.14 | Done | Switch on the Plan screen, `profiles.emergency_study` (migration 0031), `studyLimits` in `_shared/validate.ts`, used by both planners and rescheduling. |
| FR-3.1 to FR-3.9 | Done | Documents tab (picker, status, retry), `process-document`, quiz screen with stored attempts. |
| FR-3.10 | Done | A READY lecture has Save, then a choice of Markdown or plain text. The file name is the document title. |
| FR-3.11 | Done | Deleting a document removes the row and its results. |
| FR-3.13 | Done | `document_pages`, written by `process-document` (ADR 0009). |
| FR-3.12 | Done | Counted in `document_jobs`; `RateLimited` over 20 in 24 hours. |
| FR-3.14 to FR-3.15 | Done | `generate-flashcards`, flashcards on the lecture screen, `lib/flashcards.ts` (ADR 0010). |
| FR-3.16 | Done | `explain-answer`, button under a wrong quiz answer (ADR 0011). |
| FR-3.17 | Done | `ask-lecture`, Study Buddy on the lecture screen (ADR 0012). |
| FR-3.18 | Done | `_shared/course-context.ts`, used by `process-document`. Lectures processed before keep their summary and quiz. |
| FR-3.19 | Done | `lib/weak-topics.ts`, "Weak topics" on the course screen; topics written by `process-document`. |
| FR-3.20 to FR-3.21 | Removed from the app | Recording and audio upload were taken off the Documents tab. `process-recording` is still deployed, for retries of earlier recordings (ADR 0013). |
| FR-3.22 | Done | `generate-exam`, `submit-exam`, mock exam view on the Lectures page (one course or all), migrations 0030 and 0038. |
| FR-3.23 | Done | "Share with a classmate" on the lecture screen, "Shared with me" on the Documents tab, migration 0034, `material_shares.sql`. |
| FR-3.24 | Done | `study-notes`, "Find examples & definitions" on the summary, migration 0036, `study_notes_rls.sql` (ADR 0023). Not yet tried against Groq. |
| FR-4.1 to FR-4.7 | Done | Groups and Project screens (owner can delete tasks and the project); membership RLS with 28 SQL assertions; assignment notifies the assignee. |
| FR-4.8 | Done | `suggest-tasks`, "Suggest a task split" on the project screen (ADR 0014). |
| FR-4.9, FR-4.10 | Done | `reassign_task()` (migration 0023); per-member counts from `lib/projects.ts`. |
| FR-5.1 to FR-5.5 | Done | Dashboard: "Study today" list (`lib/today.ts`), next 7 days, overdue, today's sessions, week hours, progress, assigned group tasks. |
| FR-5.6 | Done | `ask-copilot`, card on the dashboard (ADR 0018). |
| FR-5.7 | Done | "Performance" card on the dashboard, `lib/analytics.ts`. |
| FR-8.1 to FR-8.3 | Done | Streak card on the Plan tab (`components/StreakCard.tsx`), streak count on the Dashboard, settings in Profile, `lib/rewards.ts`; migration 0019, `study_rewards.sql`. |
| FR-10.1, FR-10.2 | Done | Focus timer on the Plan screen, `lib/focus.ts`, `focus_logs`. |
| FR-10.5 | Done | "Studying for" on the focus timer, migration 0037, `focus_item_hours.sql`. |
| FR-10.3, FR-10.4 | Done | Study rooms under Groups, `StudyRooms.tsx`, migration 0026 (ADR 0019). |
| FR-9.1 to FR-9.4 | Done (web) | `lib/offline-cache.ts`, Offline screen, `public/sw.js`. Offline is detected in the browser only; a native build shows saved lectures only when loading the session fails. |
| FR-7.1 to FR-7.3 | Done | Alerts tab; triggers on tasks and documents; dedupe key per event. |
| FR-7.4 to FR-7.6 | Done | Migration 0020, run by the 15-minute deadline scan; switches in Profile; `reminders.sql`. |
| FR-7.7 to FR-7.8 | Built, not tried on a phone | Switch in Profile (`lib/push.native.ts`), `push_tokens`, `send-push` (ADR 0017). |

### 12.1 Screens

Dashboard, Upcoming, Courses (and a course view), Plan, Documents (and a document/quiz view),
Groups (and a project view, study rooms), Alerts, Profile, Offline, plus sign in / register.

### 12.2 Non-functional requirements as built

| ID | Status |
| --- | --- |
| NFR-1 | Met on 2027-01-01 (`npm run perf`, one account on one machine over the public internet). Sequential reads: p95 166 ms, p50 128 ms, 120 reads. 10 reads in parallel: p95 217 ms, p50 133 ms, 300 reads. Target is p95 under 500 ms. The parallel run is 10 clients from one account, not the ~100 users in the requirement. |
| NFR-2 | Met on 2027-01-01 (`npm run perf`). A 20-page PDF: upload (document row plus storage) max 451 ms, p50 386 ms. `process-document` answered 202 in 937 ms. Target is under 2 s. |
| NFR-3 | Met on 2026-12-31 (`npm run perf`, one account): a 20-page PDF reached `READY` in 4.4 s and a 40-page PDF in 3.1 s. Before the 18,000-character cap (#89) both sizes ended `FAILED`. |
| NFR-4 | Supabase Auth. HTTPS for the hosted Supabase project and the web app on GitHub Pages (https://alaaelmir.github.io/AI-/), deployed by `deploy.yml` after CI passes on `main`. |
| NFR-5 | RLS on every table; functions check the caller's token and validate input and LLM output. |
| NFR-6 | LLM key is only an Edge Function secret (`.env.example` holds only the Supabase URL and anon key). |
| NFR-7 | Exam titles, due dates and topics, lecture text, course syllabi and recorded audio go to the LLM provider. Groq's terms were reviewed (see [groq-data-retention.md](groq-data-retention.md)): no training on inputs or outputs, not retained by default, and data is processed in the US. The owner turned on Zero Data Retention in the Groq console on 2027-01-01 (#192), so inputs and outputs are not kept. Acceptable for the MVP. The Data Processing Addendum was not read in full. |
| NFR-8 | Met by the 5-minute stale rule and retry. |
| NFR-9 | Provider set by environment variables; the call is inline in each function, not a shared adapter. |
| NFR-10 | Met on 2027-01-01 on a physical phone: add an item, generate a plan, and upload a PDF worked. The bottom bar, forms and dark mode were usable. Earlier check in a 390px-wide browser: the side rail becomes a labelled bottom bar. Contrast ratios and control labels are guarded by unit tests (#55, #56), and Lighthouse accessibility on the login page scored 100 (Edge, mobile). WCAG 2.1 AA remains a target. |
| NFR-11 | `npm test` in `src/` runs unit tests (validators, dashboard maths, quiz scoring) and SQL RLS tests in PGlite. `npm run test:e2e` runs an end-to-end check (Playwright login + add course in the web build, and a script that calls each Edge Function with a test account). It needs a Supabase project and a dedicated test account, so it is not part of `npm test` or CI. |
| NFR-12 | Met: 20 runs per student per rolling 24 hours for documents (FR-3.12) and for plans (FR-2.12). Separate limits: 2 recordings, 10 lecture questions, 10 copilot questions and 5 mock exam runs per 24 hours. |
| NFR-14 | Met: switch in Profile, `lib/theme.ts`. Tests check contrast and that screens and components use no hardcoded hex colours. |
