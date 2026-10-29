# Requirements

> SRS of record for the AI-Powered Student Companion. Lab 2/3 is not in this
> repo; this file is the authoritative requirements list. FR-1 to FR-6 match
> Lab 5. Priorities use MoSCoW. Closed decisions are recorded here and in
> `docs/decisions/`.

## 1. Purpose and scope

University students juggle courses, deadlines, exams, lecture material and group
projects across many tools. The Student Companion is a web application that
puts these in one place: students track academic work, generate study plans from
upcoming exams, and turn lecture PDFs into LLM-produced summaries and quizzes.

**In scope (v1, end of semester):** web app, accounts, academic tracking,
algorithmic study plans, PDF summaries/quizzes, group-project tasks, dashboard,
in-app reminders.

**MVP (first coding increment):** FR-6, FR-1 except reminders, FR-2 except
rebalance, FR-3 except export, FR-5 (core widgets). See §11.

**Out of scope (v1):** native mobile apps, LMS integration, real-time chat,
offline mode, OCR for scanned PDFs, email/push delivery, LLM-written study
plans.

## 2. Users and roles

| Role | Description |
| --- | --- |
| Student | Registered user. Manages own courses, plans, documents. Can be member of group projects. |
| Group member | A Student who belongs to a group project; can view the project, create tasks, and update tasks assigned to them. |
| Project owner | The Student who created a group project; can add/remove members and assign tasks. Also a member. |
| System (worker/scheduler) | Non-human actor: processes PDFs, calls the LLM, creates in-app notifications. |

There is no admin role in v1. Courses are **private to the student who created
them** (not a shared university catalog). A group project may optionally link
to one of the owner's courses.

## 3. Functional requirements

### FR-6 Authentication and accounts (Must) — MVP

| ID | Requirement |
| --- | --- |
| FR-6.1 | A visitor can register with email, name and password. |
| FR-6.2 | The system rejects duplicate emails and passwords shorter than 8 characters. |
| FR-6.3 | A student can log in and out. Login issues a JWT access token (15 minutes) and a refresh token (7 days). |
| FR-6.4 | Passwords are stored only as salted bcrypt hashes. |
| FR-6.5 | A student can view and update their profile (name; email change is out of v1). |
| FR-6.6 | A student can access only their own data and group projects they belong to. |

### FR-1 Academic management (Must) — MVP except FR-1.7

| ID | Requirement |
| --- | --- |
| FR-1.1 | A student can create, edit, archive and list courses (code, name, semester). |
| FR-1.2 | A student can create, edit, delete assignments (title, due date, weight, estimated hours) under a course. |
| FR-1.3 | A student can create, edit, delete exams (title, date, duration minutes, topics) under a course. |
| FR-1.4 | A student can mark an assignment or exam complete; the system shows status (`OPEN` / `DONE`), overdue flag and days remaining. |
| FR-1.5 | A student can log hours worked on an assignment. |
| FR-1.6 | A student can list upcoming `OPEN` items across their courses, sorted by due date. |
| FR-1.7 | The system creates an in-app notification 24 hours before an item's due date (Should; v1, not MVP). |

### FR-2 Study plan generation (Must) — MVP except FR-2.7

Study plans are produced by a **replaceable scheduling strategy**, not by the
LLM. Default v1 strategy: earliest-deadline-first, then fill remaining
availability with exam topics in round-robin.

Weekly availability is a list of windows `{ weekday, startTime, endTime }` in
the student's local time. Session duration is 60 minutes unless a window is
shorter.

| ID | Requirement |
| --- | --- |
| FR-2.1 | A student can select upcoming exams they own and enter weekly availability. |
| FR-2.2 | The system generates a study plan of dated sessions (topic, start, duration) covering the selected exams before their dates. |
| FR-2.3 | If none of the selected exams exist, are owned by the student, or are still upcoming, the system returns `NoUpcomingExams` and creates no plan. |
| FR-2.4 | Sessions never fall outside the entered availability and never on or after the exam's due date. |
| FR-2.5 | A student can view the plan by day in a calendar. |
| FR-2.6 | A student can mark a session complete or reschedule it within remaining availability and before the exam. |
| FR-2.7 | A student can trigger a rebalance; remaining incomplete sessions are redistributed over remaining time (Should; v1, not MVP). |
| FR-2.8 | Scheduling strategy is replaceable without changing the controller/API. |

### FR-3 Lecture assistance (Must) — MVP except FR-3.10

This is the only v1 feature that calls an LLM.

| ID | Requirement |
| --- | --- |
| FR-3.1 | A student can upload a PDF to a course they own. |
| FR-3.2 | The system accepts only `application/pdf` (or `.pdf`), max **10 MB** and **40 pages**. Other types/sizes are rejected before storage. |
| FR-3.3 | Upload returns immediately (`202 Accepted`) with a document ID; processing runs in the background. |
| FR-3.4 | Document status is one of `PROCESSING`, `READY`, `FAILED`, and is visible to the student. |
| FR-3.5 | On success the system produces one summary and one quiz of **5** multiple-choice questions (4 options, one correct). |
| FR-3.6 | Unreadable or scanned PDFs (no extractable text) end as `FAILED` with a student-visible reason. OCR is out of v1. |
| FR-3.7 | LLM timeouts/errors are retried with back-off up to 3 attempts, then `FAILED`. |
| FR-3.8 | Malformed LLM output is rejected by schema validation and treated as a failure, never shown as a result. |
| FR-3.9 | A student can take the quiz, submit answers and see the score and correct answers. |
| FR-3.10 | A student can export a summary as Markdown or plain text (Could; not MVP). |
| FR-3.11 | A student can delete a document, its file, and its generated results. |
| FR-3.12 | Each student is limited to **20** document-processing jobs per rolling 24 hours (NFR-12). |

### FR-4 Group projects (Should) — v1, not MVP

| ID | Requirement |
| --- | --- |
| FR-4.1 | A student can create a group project (title, deadline), optionally linked to one of their courses. The creator becomes owner and first member. |
| FR-4.2 | The owner can add members by registered email. Tasks cannot be created until the project has at least two members. |
| FR-4.3 | Members can create tasks (description, due date) and assign each to at most one member. |
| FR-4.4 | The assignee or owner can update task status (`TODO`, `IN_PROGRESS`, `DONE`). |
| FR-4.5 | The system computes project progress as `DONE` tasks / total tasks (0% if none). |
| FR-4.6 | An assignee receives an in-app notification when a task is assigned to them. |

### FR-5 Dashboard (Should) — MVP (core widgets)

| ID | Requirement |
| --- | --- |
| FR-5.1 | The dashboard shows upcoming deadlines for the next **7** days. |
| FR-5.2 | It shows workload (sum of study-session hours in the current week, plus remaining estimated hours on `OPEN` assignments) and completion progress (done vs open academic items). |
| FR-5.3 | It shows today's study sessions and, once FR-4 exists, group tasks assigned to the student. |
| FR-5.4 | It highlights overdue `OPEN` items. |

## 4. Use cases (key)

| ID | Use case | FR | Priority | Slice |
| --- | --- | --- | --- | --- |
| UC-1 | Register and log in | FR-6 | Must | MVP |
| UC-2 | Generate study plan for upcoming exams | FR-2 | Must | MVP |
| UC-3 | Add course, assignment or exam | FR-1 | Must | MVP |
| UC-4 | View dashboard | FR-5 | Should | MVP |
| UC-5 | Upload lecture PDF and generate summary and quiz | FR-3 | Must | MVP |
| UC-6 | Take quiz | FR-3 | Must | MVP |
| UC-7 | Create group project and assign tasks | FR-4 | Should | v1 |

Flows for UC-2 and UC-5 are in [architecture.md](architecture.md) and the
sequence diagrams in `docs/`.

## 5. Non-functional requirements

| ID | Category | Requirement |
| --- | --- | --- |
| NFR-1 | Performance | Standard API reads respond within 500 ms at the 95th percentile at expected load (~100 concurrent users). |
| NFR-2 | Performance | Upload requests return within 2 s regardless of PDF processing time. |
| NFR-3 | Performance | A typical 20-page PDF reaches `READY` or `FAILED` within 2 minutes. |
| NFR-4 | Security | All traffic over HTTPS in deployed environments; passwords hashed with bcrypt; JWTs expire as in FR-6.3. |
| NFR-5 | Security | All inputs validated; queries parameterized; per-user authorization on every protected endpoint. |
| NFR-6 | Security | Secrets live in environment variables, never in the repo. |
| NFR-7 | Privacy | Lecture content is sent only to the configured LLM provider, is not logged in full, and is deleted when the student deletes the document. Review the chosen provider's retention terms before first production use. |
| NFR-8 | Reliability | Failed jobs never leave a document stuck in `PROCESSING`; each job ends `READY` or `FAILED`. A worker crash re-queues or fails the job; it does not stay `PROCESSING` forever. |
| NFR-9 | Portability | LLM provider swappable by changing only the AI service adapter. |
| NFR-10 | Usability | Core flows (add item, generate plan, upload PDF) usable on desktop and phone browsers; WCAG 2.1 AA as a target (Could). |
| NFR-11 | Maintainability | Modules own their logic; DB access only via repositories; new features include tests. |
| NFR-12 | Cost | LLM spend bounded by FR-3.12 (20 jobs/user/day) and FR-3.2 (40 pages). |
| NFR-13 | Availability | Best-effort for a student project; no formal SLA. |

## 6. Data requirements

Entities and relationships are defined in [architecture.md §4](architecture.md):
User, Course, AcademicItem (Assignment, Exam), StudyPlan, StudySession,
LectureDocument, Summary, Quiz, Question, GroupProject, Task, Notification,
ProcessingJob.

Enums used everywhere (API, DB, UI):

| Enum | Values |
| --- | --- |
| Academic item status | `OPEN`, `DONE` |
| Document status | `PROCESSING`, `READY`, `FAILED` |
| Task status | `TODO`, `IN_PROGRESS`, `DONE` |
| Notification type | `DEADLINE`, `TASK_ASSIGNED`, `DOCUMENT_READY` |
| Notification state | `UNREAD`, `READ` |

API errors use `{ "error": { "code": string, "message": string } }`. Known
codes include `NoUpcomingExams`, `ValidationError`, `Unauthorized`,
`Forbidden`, `NotFound`, `PayloadTooLarge`, `UnsupportedMediaType`,
`RateLimited`, `Conflict`.

## 7. External interfaces

| System | Purpose | v1 / MVP choice |
| --- | --- | --- |
| LLM API | Summaries and quizzes only | OpenAI-compatible HTTP API; first adapter OpenAI; model from `LLM_MODEL` |
| Object storage | Lecture PDFs | Local filesystem behind a storage interface (S3-compatible later) |
| Notifications | Reminders | In-app `Notification` records; no email/push in v1 |
| PostgreSQL | Persistence | Local PostgreSQL via `DATABASE_URL` (Supabase compatible later) |
| Job queue | PDF + LLM work | Database-backed job table + Node worker (no Redis in MVP) |

## 8. Constraints and assumptions

- One-semester timeline, team of three, Scrum with two-week sprints.
- Stack (locked for implementation): TypeScript, Next.js web client, Node.js +
  Express API, PostgreSQL. See ADR 0002–0006.
- Students have a modern browser and internet access.
- Lecture PDFs contain extractable text; scanned PDFs fail with a visible reason.
- LLM output quality varies; summaries and quizzes are study aids, not authoritative.
- Study-plan quality depends on exam topics and availability the student enters.

## 9. Closed questions (were open; now decided)

| # | Question | Decision |
| --- | --- | --- |
| 1 | Is the LLM involved in study-plan scheduling? | **No.** FR-2 uses `SchedulingStrategy`. The LLM is FR-3 only. README/AI_CONTEXT previously implied otherwise; those files follow this decision. ADR 0004. |
| 2 | Upload limits and OCR? | PDF only, 10 MB, 40 pages, no OCR. |
| 3 | Group-project roles? | Owner adds/removes members; members create tasks; assignee or owner updates status. FR-4. |
| 4 | Reminder channel? | In-app notifications in v1. Email/push deferred. |
| 5 | Which LLM provider? | Provider-neutral adapter; first implementation is OpenAI-compatible. ADR 0006. |
| 6 | Map to Lab 2/3 SRS? | This file **is** the SRS of record. If a Lab 2/3 document appears, map IDs here rather than forking a second list. |

## 10. Traceability

| FR | Architecture module | Use case | Slice |
| --- | --- | --- | --- |
| FR-1 | Academic management | UC-3 | MVP (FR-1.7 v1) |
| FR-2 | Study plan generator | UC-2 | MVP (FR-2.7 v1) |
| FR-3 | Document processing, worker, AI adapter | UC-5, UC-6 | MVP (FR-3.10 Could) |
| FR-4 | Group project module | UC-7 | v1 |
| FR-5 | Dashboard and analytics | UC-4 | MVP |
| FR-6 | Authentication | UC-1 | MVP |

## 11. MVP vs v1

Build in this order so a demo exists before group-project work starts.

1. **MVP:** auth, courses/assignments/exams, study plan + calendar, PDF →
   summary/quiz, dashboard (upcoming 7 days, overdue, today's sessions,
   workload).
2. **v1 remainder:** group projects, in-app deadline/task notifications,
   study-plan rebalance, document-ready notification.
3. **Could / later:** summary export, WCAG 2.1 AA, email/push, OCR, extra
   scheduling strategies (balanced load, spaced repetition).
