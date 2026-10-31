# Architecture

> Software design for the AI-powered Student Companion, carried forward from
> Lab 5 and aligned with [`requirements.md`](requirements.md). Stack choices
> below are **accepted for implementation** (ADR 0002–0006). Application code
> does not exist yet; do not describe these modules as implemented.

## 1. Overview

The Student Companion is a web application for managing courses, assignments,
exams, deadlines, study plans, lecture materials, and group projects. The
design is a layered, modular monolith: a Next.js web client calls a single
Express REST API. Feature modules use a shared repository layer for PostgreSQL.
A background worker handles slow PDF extraction and LLM work. A scheduler
writes in-app notifications for approaching deadlines.

Study plans are **algorithmic** (Strategy pattern). The LLM is used only to
turn lecture PDFs into a summary and quiz.

Development methodology: Scrum with two-week sprints.

## 2. Component diagram

```mermaid
flowchart LR
    Student --> Web["Web client<br/>Next.js"]
    Web --> API["REST API<br/>Express"]

    API --> Auth["Authentication"]
    API --> Academic["Academic management"]
    API --> Plans["Study plan"]
    API --> Documents["Document processing"]
    API --> Projects["Group projects"]
    API --> Dashboard["Dashboard and analytics"]
    API --> Notes["Notifications"]

    Auth --> Repositories["Repository layer"]
    Academic --> Repositories
    Plans --> Repositories
    Documents --> Repositories
    Projects --> Repositories
    Dashboard --> Repositories
    Notes --> Repositories
    Repositories --> DB[("PostgreSQL")]

    Documents --> Files[("File storage<br/>local disk / later S3")]
    Documents --> Queue[["Job table"]]
    Queue --> Worker["Background worker"]
    Worker --> PDF["PDF text extraction"]
    Worker --> AI["AI service adapter"]
    AI --> LLM["OpenAI-compatible LLM API"]
    Worker --> Repositories

    Scheduler["Notification scheduler"] --> Repositories
```

The PNG in this folder (`Architecture Diagram.png`) is the Lab 5 figure. It
still shows “Email / Push” and “PostgreSQL / Supabase”. Treat **this mermaid
diagram and this document** as the current design: notifications are in-app;
Postgres is local via `DATABASE_URL`; file storage is local behind an
interface.

The API layer is the single entry point for routing, input validation,
authentication/authorization, and error handling. Application modules own
feature-specific business logic and access persisted data only through
repositories. Dashboard and notification code **read via repositories**; they
must not import another feature module’s internals. Domain events (deadline
approaching, task assigned, document ready) keep producers from depending on
consumers.

PDF and LLM processing run outside the request path; uploads return `202
Accepted` while the job is processed.

### Component responsibilities

| Component | Responsibility |
| --- | --- |
| Web client | Dashboard, calendar, forms, PDF upload, quiz, and (v1) project-board screens; calls the REST API. |
| API layer | Routes requests, validates input, applies JWT authentication/authorization, and returns `{ error: { code, message } }` on failure. |
| Authentication module | Registration, login, bcrypt hashing, access/refresh tokens, profile. |
| Academic management module | CRUD and status tracking for courses, assignments, exams; upcoming-item queries. |
| Study plan generator | Creates and rebalances sessions using upcoming exams, topics, availability, and a `SchedulingStrategy`. Default: earliest-deadline-first. |
| Document processing module | Validates PDF uploads, stores files, creates processing jobs, exposes status and results. |
| Job table and background worker | Runs text extraction and LLM requests asynchronously, retries transient failures, records job status. |
| AI service adapter | Builds prompts, calls an OpenAI-compatible LLM, validates structured output as Summary and Quiz/Question. |
| Group project module | Projects, members, task assignment/status, progress. Implemented in Supabase for v1 as RLS tables plus an `add_project_member` function (no API module). |
| Dashboard and analytics module | Aggregates workload, progress, study-plan, and deadline data. |
| Notification module + scheduler | Persists in-app notifications. Implemented for v1 in Supabase: database triggers (task assigned, document ready) and a `pg_cron` job every 15 minutes for approaching deadlines; the app polls every 30 s. |
| Repository layer and PostgreSQL | Encapsulates data access; transactional integrity. |
| File storage | Stores lecture PDFs outside the database (local disk in MVP). |

## 3. Key modules

| Module | Responsibility | Location when code starts |
| --- | --- | --- |
| Web client | Student-facing screens and API calls | `apps/web` — Next.js App Router |
| API layer | REST endpoints, middleware, validation, errors | `apps/api` — Express |
| Authentication | Accounts, bcrypt, JWT lifecycle | `apps/api` module |
| Academic management | Courses and academic items | `apps/api` module |
| Study plan | Plan orchestration and scheduling strategies | `apps/api` module |
| Document processing | Upload lifecycle, jobs, summaries, quizzes | `apps/api` module |
| Group projects | Projects, membership, tasks | `apps/api` module (after MVP) |
| Dashboard and analytics | Workload and progress aggregation | `apps/api` module |
| Notifications | In-app notification CRUD | `apps/api` module |
| Repositories | Persistence interfaces and PostgreSQL | `apps/api` data layer |
| Background worker | PDF extraction and AI job execution | `apps/api` worker process |
| Notification scheduler | Deadline scan | `apps/api` scheduled process |

Folder names above are the intended layout; create them when scaffolding
starts. Shared TypeScript types may live in `packages/shared`.

## 4. Data model

UUIDs for all primary keys. PostgreSQL table names are `snake_case`.

| Entity | Key data and behavior | Relationships |
| --- | --- | --- |
| User | `userId`, email (unique), password hash, name | Owns courses and study plans; joins group projects; receives notifications. |
| Course | `courseId`, `ownerId`, code, name, semester, archived flag | Composes academic items and lecture documents; may be linked from group projects. |
| AcademicItem (abstract) | `itemId`, title, due date, status `OPEN`/`DONE` | Belongs to a course; base type for Assignment and Exam. Mapped as a table with a type discriminator. |
| Assignment | Weight, estimated hours, hours logged | Extends AcademicItem. |
| Exam | Topics (`text[]`), duration minutes | Extends AcademicItem; a study plan prepares for one or more exams. |
| StudyPlan | `planId`, start date, end date | Owned by a User; composes StudySessions; uses a SchedulingStrategy (code, not a table). |
| StudySession | topic, start time, duration minutes, `completed` | Composed by a StudyPlan; optionally tied to an Exam. |
| LectureDocument | file name, storage key, extracted text, status, failure reason | Belongs to a Course; file in object storage; has Summary and Quiz. |
| Summary | content, created at | Associated with a LectureDocument (1:1). |
| Quiz | difficulty (default medium) | Associated with a LectureDocument (1:1); composes Questions. |
| Question | prompt, four options, correct option index | Composed by a Quiz. |
| GroupProject | title, deadline, `ownerId`, optional `courseId` | Two or more members before tasks; composes Tasks. |
| Task | description, status, due date, optional assignee | Composed by a GroupProject. |
| Notification | user, message, type, state, created at | Created for academic-item, task, or document-ready events. |
| ProcessingJob | document id, attempts, last error, locked at | Used by the worker; not shown on the Lab 5 class diagrams. |

Assignment and Exam share deadline behavior through AcademicItem; they are the
only planned inheritance relationship. Scheduling behavior belongs in
strategies, not on Exam.

**Diagram lag:** `Class Diagram view A.png` and `Class diagram, view B.png`
are Lab 5 exports. They omit standalone `Question` and `Notification` classes
(called out in Lab 5 peer self-review) and still label User–Course as
“enrolls in”. This section is authoritative. Update the PNGs when the diagrams
are redrawn; do not implement from the PNGs if they disagree with this table.

`Exam.getReadiness()` on view A is **not** a v1 requirement. Do not build it
in MVP.

## 5. Key flows

### Generate a study plan (UC-2 / FR-2)

1. The student selects upcoming exams and weekly availability in the web client.
2. The client sends `POST /study-plans` with exam IDs and availability windows.
3. The controller authenticates the request and asks StudyPlanService to
   generate a plan for that user.
4. The service loads the selected upcoming exams through ExamRepository.
   If none qualify, the API returns `400` with `NoUpcomingExams`.
5. Otherwise the service delegates allocation to `SchedulingStrategy`
   (sequence diagram step 9 still shows `allocateSessions()` on the service;
   implement that call as a strategy, per Lab 5).
6. The service saves the plan and sessions through StudyPlanRepository.
7. The API returns `201 Created`; the client shows sessions in the calendar.

No LLM is invoked in this flow.

### Upload a lecture PDF and generate study material (UC-5 / FR-3)

1. The student selects a course and uploads a PDF using
   `POST /courses/{id}/documents`.
2. The API validates type, size, and page count. Document Processing stores
   the file, persists a `PROCESSING` document and a `ProcessingJob`, and
   returns.
3. The API returns `202 Accepted` with the document ID.
4. A background worker extracts and chunks the PDF text, then calls the AI
   service adapter for a summary and five quiz questions.
5. The adapter validates the provider JSON and maps it to Summary, Quiz, and
   Question rows. The worker marks the document `READY` (or `FAILED`).
6. The client polls `GET /documents/{docId}` until status is terminal, then
   `GET /documents/{docId}/results`.

Failure paths match FR-3.6–FR-3.8. Sequence diagram Figure 4 is still correct
on the happy path; persistence goes through repositories, not a generic
“Database” actor.

## 6. The AI-assisted component

The AI feature runs in the background worker. For a validated lecture PDF, the
worker extracts and chunks text. The provider-neutral adapter sends the text
plus generation instructions to the configured OpenAI-compatible API, validates
the structured response, and persists Summary / Quiz / Question.

This is **not** used for study-plan generation.

AI work is asynchronous so slow calls do not block uploads. Transient failures
retry with back-off up to three times. Invalid output or exhausted retries
yield `FAILED`, never a success-shaped payload. Unreadable PDFs fail with a
student-visible reason.

## 7. REST API (MVP unless noted)

All endpoints except register/login require `Authorization: Bearer <access>`.
JSON request/response. Multipart only for upload.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/auth/register` | email, name, password |
| POST | `/auth/login` | returns access + refresh |
| POST | `/auth/refresh` | refresh token |
| POST | `/auth/logout` | invalidate refresh |
| GET | `/users/me` | |
| PATCH | `/users/me` | name |
| GET | `/courses` | owner's courses |
| POST | `/courses` | |
| GET | `/courses/{id}` | |
| PATCH | `/courses/{id}` | includes archive |
| GET | `/courses/{id}/items` | assignments + exams |
| POST | `/courses/{id}/assignments` | |
| POST | `/courses/{id}/exams` | |
| PATCH | `/academic-items/{id}` | |
| DELETE | `/academic-items/{id}` | |
| POST | `/academic-items/{id}/complete` | |
| POST | `/assignments/{id}/hours` | add hours worked |
| GET | `/academic-items/upcoming` | |
| POST | `/study-plans` | `{ examIds, availability }` |
| GET | `/study-plans/{id}` | |
| GET | `/study-plans/{id}/sessions` | optional `date` |
| PATCH | `/sessions/{id}` | complete or reschedule |
| POST | `/study-plans/{id}/rebalance` | v1, not MVP |
| POST | `/courses/{id}/documents` | multipart PDF |
| GET | `/documents/{id}` | status |
| GET | `/documents/{id}/results` | 409 if not `READY` |
| POST | `/quizzes/{id}/attempts` | `{ answers: number[] }` |
| DELETE | `/documents/{id}` | |
| GET | `/dashboard` | FR-5 widgets |
| GET | `/notifications` | v1 |
| PATCH | `/notifications/{id}/read` | v1 |
| POST | `/projects` | v1 |
| GET | `/projects/{id}` | v1 |
| POST | `/projects/{id}/members` | v1 |
| POST | `/projects/{id}/tasks` | v1 |
| PATCH | `/tasks/{id}` | v1 |

## 8. Design patterns (from Lab 5)

| Pattern | Where |
| --- | --- |
| Strategy | `SchedulingStrategy` for study plans |
| Adapter | `LLMProvider` / AI service adapter |
| Observer (events) | Document ready, task assigned, deadline approaching |
| Repository | All persistence |
| Factory | `AcademicItemFactory` for Assignment vs Exam |

## 9. Known trade-offs

- The modular monolith keeps implementation and deployment manageable for a
  small team. Module boundaries are enforced by convention and folder layout.
- Microservices were rejected (ops overhead). BaaS-only was rejected (study
  plan and PDF pipeline need testable application services). Managed Postgres
  (e.g. Supabase) remains compatible with `DATABASE_URL`.
- A database-backed job table avoids Redis for MVP; it will not match Redis
  throughput and is acceptable at class scale.
- Local disk storage is not multi-instance safe; fine for one API + one worker
  on a single machine.
- Native mobile, LMS, chat, offline, OCR, and email/push stay out of v1.
