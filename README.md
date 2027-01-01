<div align="center">

# Online Quiz & Assessment Platform

**Create assessments. Take timed quizzes. Grade answers. Track performance.**

A backend-focused, full-stack academic project with two independent database implementations and a shared React interface.

![Node.js](https://img.shields.io/badge/Node.js-339933?style=flat-square&logo=nodedotjs&logoColor=white)
![Express](https://img.shields.io/badge/Express.js-222222?style=flat-square&logo=express&logoColor=white)
![SQLite](https://img.shields.io/badge/SQLite-003B57?style=flat-square&logo=sqlite&logoColor=white)
![MongoDB](https://img.shields.io/badge/MongoDB-47A248?style=flat-square&logo=mongodb&logoColor=white)
![React](https://img.shields.io/badge/React-20232A?style=flat-square&logo=react&logoColor=61DAFB)
![JWT](https://img.shields.io/badge/JWT-333333?style=flat-square&logo=jsonwebtokens&logoColor=white)

**LG-11 · Backend Development Fundamentals · B.Tech CSE (AI & ML)**

[Live Demo](#live-demo) · [Features](#features) · [Architecture](#architecture) · [Getting Started](#getting-started) · [API Reference](#api-reference) · [Project Team](#project-team)

</div>

---

## Live Demo

| Service | Platform | URL |
| --- | --- | --- |
| **Frontend (React + Vite)** | Vercel | <https://online-quiz-and-assessment-portal.vercel.app> |
| **Backend API (Phase 2 — MongoDB)** | Render | <https://online-quiz-and-assessment-portal.onrender.com> |
| **API Health Check** | Render | <https://online-quiz-and-assessment-portal.onrender.com/health> |

> The live deployment runs **Phase 2 (MongoDB Atlas)**. Because Render's free tier uses an ephemeral filesystem, **Phase 1 (SQLite)** is kept in this repository for local execution and relational-database demonstration. *(The first request to the free-tier backend may take 30–50 seconds to wake up after idle time.)*

## Overview

The Online Quiz & Assessment Platform connects administrators, instructors, and students in one assessment workflow. Instructors organize question banks, publish timed quizzes, and review performance. Students attempt published quizzes within a server-enforced time limit, save answers, and receive automatically graded results.

The project demonstrates the same backend business logic using both a **relational database (SQLite)** and a **document database (MongoDB)**. A shared React frontend connects to either backend through the REST API. The focus is on authentication, authorization, data integrity, modular APIs, validation, timed assessments, concurrency safety, and efficient CSV streaming.

## Features

| Module | Capabilities |
| --- | --- |
| Authentication & users | Student registration, login, bcrypt password hashing, JWT authentication, role-based access control, and user administration |
| Subjects & question bank | CRUD operations, MCQ options and answer keys, difficulty levels, tags, text search, logical difficulty sorting, pagination, and streamed CSV import |
| Quiz management | Draft creation, question selection, marks, duration, passing percentage, optional attempt limits, publishing, and unpublishing |
| Quiz versioning | Immutable published snapshots preserve questions, marks, and answer keys so existing attempts are graded against the exact version started |
| Timed attempts | Server-generated deadlines, answer saving, single submission, automatic timeout finalization, and per-quiz `maxAttempts` enforcement across versions |
| Grading & results | Server-side scoring, pass/fail status, question-by-question breakdowns, performance reports, and streamed CSV result export |
| Frontend | Clean React interface for dashboards, authentication, users, subjects, questions, quizzes, live timed attempts, results, and reports |

## User Roles

| Capability | Admin | Instructor | Student |
| --- | :---: | :---: | :---: |
| Manage user accounts and roles | ✓ | — | — |
| Manage subjects and question banks | ✓ | ✓ | — |
| Create, publish, and manage quizzes | ✓ | Own quizzes | — |
| Browse published quizzes | ✓ | ✓ | ✓ |
| Take quizzes and save answers | — | — | ✓ |
| View attempt and result information | All | Own quizzes | Own results |
| View performance reports and export CSV | ✓ | Own quizzes | — |

Public registration creates `student` accounts only. Privileged accounts (`admin` / `instructor`) must be provisioned by an existing admin or directly in the database.

## Architecture

```mermaid
flowchart TD
    UI[React + Vite Frontend] -->|HTTP / REST API| API[Express Server]
    API --> MW[Authentication, Authorization and Validation]
    MW --> R[Modular Routes]
    R --> C[Controllers]
    C --> G[Grading and CSV Utilities]
    C --> D{Selected Backend Phase}
    D --> S[(Phase 1: SQLite)]
    D --> M[(Phase 2: MongoDB)]
    G --> O[Results and Reports]
```

Both phases run as independent servers with the same REST API contract. Choose either backend for a session—no migration or synchronization between them is required.

### Backend Phases

| | Phase 1 — SQLite | Phase 2 — MongoDB |
| --- | --- | --- |
| Directory | [`phase1-sqlite/`](phase1-sqlite/) | [`phase2-mongodb/`](phase2-mongodb/) |
| Database access | `sqlite` + `sqlite3` | Mongoose |
| Data organization | 10 relational tables | 8 Mongoose models |
| Relationships | Foreign keys, joins, and junction tables | Document references and `populate()` |
| Data operations | Parameterized SQL and serialized transactions | Schema validation and atomic conditional updates |
| Default API port | `4000` | `4001` |
| Course alignment | Modules 1–7 | Modules 8–10 |

### Assessment Lifecycle

```mermaid
flowchart LR
    A[Create draft quiz] --> B[Add questions and marks]
    B --> C[Publish version]
    C --> D[Student starts attempt]
    D --> E[Save answers]
    E --> F{Submit or deadline reached}
    F --> G[Grade on-time answers]
    G --> H[Result and report]
```

## Technology Stack

- **Frontend:** React 18, React Router, Vite, Lucide React, HTML, and CSS
- **Backend:** Node.js, Express.js, modular CommonJS controllers, middleware, and routers
- **Databases:** SQLite (`sqlite` + `sqlite3`) and MongoDB (`mongoose`)
- **Security:** `bcrypt`, JSON Web Tokens (`jsonwebtoken`), role-based and resource-ownership authorization
- **File & stream handling:** Node.js `fs.promises` async logging and `Transform` / `pipeline()` CSV streams

## Project Structure

```text
Online-quiz-and-Assessment-portal/
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── pages/
│   │   ├── utils/
│   │   ├── App.jsx
│   │   ├── api.js
│   │   └── main.jsx
│   ├── index.html
│   ├── package.json
│   └── vite.config.js
├── phase1-sqlite/
│   ├── config/
│   ├── controllers/
│   ├── middlewares/
│   ├── routes/
│   ├── utils/
│   ├── package.json
│   └── server.js
├── phase2-mongodb/
│   ├── config/
│   ├── controllers/
│   ├── middlewares/
│   ├── models/
│   ├── routes/
│   ├── utils/
│   ├── package.json
│   └── server.js
├── .gitignore
└── README.md
```

## Getting Started

### 1. Prerequisites

- Node.js and npm (Node.js 22 LTS recommended)
- Git
- A running MongoDB instance or MongoDB Atlas cluster (required for Phase 2 only)

Clone the repository:

```bash
git clone https://github.com/g-shravana-manikanta/Online-quiz-and-Assessment-portal.git
cd Online-quiz-and-Assessment-portal
```

### 2. Configure and Start a Backend

Choose **one** phase. Create a private `.env` file inside the chosen phase directory.

Generate a strong random JWT secret:

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

#### Option A: Phase 1 — SQLite

Create `phase1-sqlite/.env`:

```dotenv
PORT=4000
JWT_SECRET=<paste-generated-secret-here>
JWT_EXPIRES_IN=2h
SQLITE_DB_PATH=./data/quiz_portal.sqlite
NODE_ENV=development
LOG_DIR=logs
```

Start the server:

```bash
cd phase1-sqlite
npm install
npm start
```

The SQLite database and tables initialize automatically on startup. Health check: <http://localhost:4000/health>

#### Option B: Phase 2 — MongoDB

Create `phase2-mongodb/.env`:

```dotenv
PORT=4001
JWT_SECRET=<paste-generated-secret-here>
JWT_EXPIRES_IN=2h
MONGODB_URL=mongodb://127.0.0.1:27017/quiz_portal
NODE_ENV=development
LOG_DIR=logs
```

Replace `MONGODB_URL` with your own MongoDB Atlas URI if using a cloud cluster. Then start the server:

```bash
cd phase2-mongodb
npm install
npm start
```

Health check: <http://localhost:4001/health>

> Keep `.env` files, tokens, and database credentials out of Git. `LOG_DIR` and `NODE_ENV` are optional; all other variables above are required and validated at startup.

### 3. Start the Frontend

Open a **second terminal** from the repository root while the selected backend is running:

```bash
cd frontend
npm install
```

Run the script matching your backend:

| Backend | Command |
| --- | --- |
| SQLite (`4000`) | `npm run dev:sqlite` |
| MongoDB (`4001`) | `npm run dev:mongo` |
| Default (MongoDB) | `npm run dev` |

Open **<http://localhost:5173>** in your browser.

Vite proxies `/api` and `/health` to the selected backend. To point to another host or port, set `VITE_API_TARGET` (e.g., `http://localhost:5000`) in a local frontend `.env` file.

Build for production:

```bash
npm run build
```

> Production deployments must route `/api` and `/health` requests to the backend server, as Vite's dev proxy is only active during local development.

### 4. First-Time Account Setup

1. Register a student account through the UI registration page or `POST /api/auth/register`.
2. For a fresh database, promote your first test user to `admin` directly inside that database (preserving the bcrypt password hash).
3. Sign in as `admin` and create `instructor` accounts via the **Users** page or `POST /api/users`.
4. Sign in as an `instructor`, create a subject, add questions (or import via CSV), and publish a quiz.
5. Sign in as a `student` and complete the timed assessment.

Accounts are stored independently in each phase's database.

## API Reference

Both backends share the same REST API structure (base URLs: `http://localhost:4000` for SQLite, `http://localhost:4001` for MongoDB).

For protected endpoints, include:

```http
Authorization: Bearer <your-jwt-token>
```

### Authentication & Users

| Method | Endpoint | Access / Purpose |
| --- | --- | --- |
| `GET` | `/health` | Public API health check and active phase info |
| `POST` | `/api/auth/register` | Public student registration |
| `POST` | `/api/auth/login` | Authenticate user and issue JWT |
| `GET` | `/api/auth/me` | Current user profile |
| `GET`, `POST` | `/api/users` | Admin list / create users |
| `GET`, `PATCH` | `/api/users/:id` | Admin or self profile view / update |
| `DELETE` | `/api/users/:id` | Admin user deletion |

### Subjects & Questions

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/subjects`, `/api/subjects/:id` | Browse subjects |
| `POST` | `/api/subjects` | Create subject (`admin`, `instructor`) |
| `PATCH`, `DELETE` | `/api/subjects/:id` | Update / delete unreferenced subject |
| `GET`, `POST` | `/api/questions` | Search, filter, sort, paginate / create questions |
| `GET`, `PATCH`, `DELETE` | `/api/questions/:id` | Read / update / delete question |
| `POST` | `/api/questions/import` | Streamed CSV import (`Content-Type: text/csv`) |

Example query with logical difficulty sorting (`easy → medium → hard`):

```http
GET /api/questions?search=array&difficulty=medium&sortBy=difficulty&order=asc&page=1&limit=10
```

Expected CSV format for `POST /api/questions/import` (or the **Import CSV** modal in the UI):

```csv
text,subjectCode,difficulty,options,correctOption,tags
"What is 2 + 2?",MATH101,easy,"2|3|4|5","4","arithmetic,basics"
```

### Quizzes & Versioning

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET`, `POST` | `/api/quizzes` | List / create draft quizzes (optional `maxAttempts`) |
| `GET`, `PATCH`, `DELETE` | `/api/quizzes/:id` | Read / update / delete quiz |
| `PUT` | `/api/quizzes/:id/questions` | Replace draft question selection and marks |
| `POST` | `/api/quizzes/:id/publish` | Freeze and publish a new version snapshot |
| `POST` | `/api/quizzes/:id/unpublish` | Unpublish quiz to allow editing |
| `GET` | `/api/quizzes/:id/versions` | Inspect immutable version history |

### Attempts & Answers

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `POST` | `/api/quizzes/:quizId/attempts` | Start a timed attempt (enforces `maxAttempts` across versions) |
| `GET` | `/api/attempts`, `/api/attempts/:id` | List / view scoped attempts (auto-finalizes if expired) |
| `GET` | `/api/attempts/:id/questions` | Snapshot questions without answer keys + saved answers |
| `PUT` | `/api/attempts/:id/answers` | Save or update answer before deadline |
| `POST` | `/api/attempts/:id/submit` | Atomically finalize and auto-grade attempt once |

### Results & Reports

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET`, `POST` | `/api/results` | List scoped results / admin creates missing graded result |
| `GET`, `PATCH`, `DELETE` | `/api/results/:id` | View breakdown / admin remarks, regrade, or delete |
| `GET` | `/api/quizzes/:quizId/report` | Performance summary and per-question accuracy |
| `GET` | `/api/quizzes/:quizId/results/export` | Stream quiz results as CSV (`text/csv`) |

## Database Design

| Entity | Responsibility |
| --- | --- |
| `User` | Account details, role, and bcrypt password hash |
| `Subject` | Course subject grouping for questions and quizzes |
| `Question` | MCQ text, options, answer key, difficulty, tags, and usage count |
| `Quiz` | Draft/published quiz configuration and optional `maxAttempts` |
| `QuizVersion` | Immutable snapshot of quiz content, marks, and grading rules |
| `Attempt` | Student session, server deadline, status, and locked quiz version |
| `Answer` | Selected option and server-side `savedAt` timestamp |
| `Result` | Earned marks, total marks, percentage, pass/fail, and breakdown |

Phase 1 (SQLite) adds `quiz_questions` and `quiz_version_questions` junction tables with foreign keys enabled (`PRAGMA foreign_keys = ON`) and parameterized SQL queries. Phase 2 (MongoDB) uses Mongoose schemas, document references, `.populate()`, and a partial unique index to block concurrent duplicate `in_progress` attempts.

## Security & Data Integrity

- Passwords stored strictly as bcrypt hashes—never plaintext.
- JWT authentication on all protected routes with role-based and ownership checks.
- Strict server-side validation on writes, options, marks, and attempt limits.
- Parameterized SQL queries (Phase 1) and validated Mongoose schemas (Phase 2).
- Immutable quiz version snapshots protect historical attempts from later edits.
- Answer keys are stripped from student attempt-question responses.
- Server-generated deadlines prevent client-side timer manipulation.
- Automatic background expiry sweep (`5000` ms) plus lazy finalization mark overdue attempts `timed_out` and grade only on-time saved answers (`savedAt <= deadline`).
- Concurrency guards block duplicate active attempts (`409 ACTIVE_ATTEMPT_EXISTS`), duplicate submissions (`409 ATTEMPT_ALREADY_FINALIZED`), and duplicate results.
- Per-quiz `maxAttempts` applies across all versions (`409 MAX_ATTEMPTS_REACHED`); omitting it or setting `null` allows unlimited attempts.
- Asynchronous logging via `fs.promises`, central error handling, and consistent JSON responses.

## Walkthrough & Manual Verification

Use the React frontend at <http://localhost:5173> (or any REST client) to verify the end-to-end flow:

1. Check `/health` to confirm which backend phase is running.
2. Register a student account and confirm privileged roles are rejected on public signup.
3. As an instructor, create a subject and questions—or use **Import CSV** with both valid and malformed rows to inspect row-level error reporting.
4. Create a quiz with marks, duration, passing percentage, and optional `maxAttempts`, then publish it as `v1`.
5. Start an attempt as a student, save answers, and verify answer keys are hidden and the live countdown matches the server deadline.
6. Submit the attempt (and confirm repeated submission returns `409`).
7. Test timeout expiry with a short duration (e.g., `0.05` min) and confirm the attempt automatically transitions to `timed_out` and grades only saved on-time answers.
8. Unpublish, edit, and republish as `v2`—confirm prior attempts stay bound to `v1` and `maxAttempts` continues counting across versions.
9. Open **Report** and click **Export CSV** as the instructor; verify another student cannot access someone else's result (`403`).

## Course Learning Outcomes

This project integrates the **Backend Development Fundamentals** syllabus (Modules 1–10): HTTP & REST APIs, Express routing, relational SQLite design and transactions, JWT authentication, middleware, error handling, async file I/O, Node.js streams, MongoDB, Mongoose, and full-stack API integration.

## Project Team

**LG-11 — Aurora (Deemed to be University)**

| Team Member | GitHub | Core Responsibility |
| --- | --- | --- |
| K Umesh | [@UmeshK2019-ksuc](https://github.com/UmeshK2019-ksuc) | Authentication, authorization, users, and middleware |
| Diviti Bharadwaj | [@bharadwaj212007](https://github.com/bharadwaj212007) | Subjects, question bank, and streamed CSV import |
| Gudivari Reddy Chathurya | [@chathurya60](https://github.com/chathurya60) | Quiz management, publishing, and version snapshots |
| Gurram Shravana Manikanta | [@g-shravana-manikanta](https://github.com/g-shravana-manikanta) | Timed attempts, answer saving, auto-expiry, and atomic submit |
| Kadiyala Sama Kruthika | [@Samaaa-ai](https://github.com/Samaaa-ai) | Automatic grading, results, reports, and streamed CSV export |

---

<div align="center">

**Built as an academic project to demonstrate practical, secure, and modular backend development.**

[View repository](https://github.com/g-shravana-manikanta/Online-quiz-and-Assessment-portal) · [Commit history](https://github.com/g-shravana-manikanta/Online-quiz-and-Assessment-portal/commits/main/) · [Contributors](https://github.com/g-shravana-manikanta/Online-quiz-and-Assessment-portal/graphs/contributors)

</div>
