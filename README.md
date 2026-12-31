# Online Quiz and Assessment Platform

Backend-first B.Tech group project for **Backend Development Fundamentals (LG 11)**.  
Rebuilt cleanly to match the beginner-to-intermediate coding style of the **NxtWave Backend Development Fundamentals (Modules 1–10)** course reading material, while enforcing every required security, validation, and concurrency safeguard.

| Folder | Phase | Database | Course Modules | Future Git Tag |
| --- | --- | --- | --- | --- |
| `phase1-sqlite/` | Phase 1 | SQLite (`sqlite` + `sqlite3`, raw parameterized SQL) | Modules 1–7 | `v1-sqlite` |
| `phase2-mongodb/` | Phase 2 | MongoDB (`mongoose`, schemas + `populate`) | Modules 8–10 | `v2-mongodb` |
| `postman/` | Testing | Postman v2.1 collection (84 requests) + sample CSV | All modules | — |

> **Note:** Git has intentionally not been initialized. Review both folders and tag `v1-sqlite` / `v2-mongodb` yourself when ready.

---

## Alignment With NxtWave Course Style (Modules 1–10)

| Course Pattern | How It Is Applied in This Project |
| --- | --- |
| CommonJS `require` / `module.exports` | Used everywhere across both phases |
| Flat MVC-style layout (`server.js`, `config/`, `middlewares/`, `models/`, `controllers/`, `routes/`, `utils/`) | No deep `src/` nesting, no custom `ApiError` / `responseHelper` wrapper classes |
| Full `request`, `response`, `next` parameter names | Consistent across every middleware and route handler |
| Named arrow functions exported from controllers | `module.exports = { registerUser, loginUser, ... }` |
| Explicit middleware on every route (`authenticateToken`, `authorizeRoles([...])`) | Matching Module 10 `middlewares/authenticateToken.js` and `middlewares/roleAuthorization.js` (no hidden `router.use()`) |
| Parameterized SQLite queries (`db.all`, `db.get`, `db.run`, `db.exec`) | Matching Modules 2–3 style, safely adapted with `?` placeholders |
| Async file logging via `fs.promises` | Module 6 non-blocking I/O; zero synchronous `fs` calls in request handlers |
| Streams using `new Transform({ transform, flush })`, `new Writable`, `Readable.from`, and `pipeline()` | Matching Module 7 (pages 24–25) |
| Direct Mongoose models in `models/*.js` queried in controllers | Matching Modules 8–10 (`new Model().save()`, `.find()`, `.findById()`, `.findByIdAndUpdate()`, `.findByIdAndDelete()`, `.sort().skip().limit()`, `.populate()`) |
| Environment variable `MONGODB_URL` in Phase 2 | Matching Module 8–9 reading materials (pages 29–35) |

---

## Team Ownership

| # | Member | Owned Module | Key Files (both phases) |
| --- | --- | --- | --- |
| 1 | **K Umesh** | Auth, users, bcrypt, JWT, RBAC, startup env validation, async request/error logging | `config/env.js`, `middlewares/logger.js`, `middlewares/authenticateToken.js`, `middlewares/roleAuthorization.js`, `middlewares/errorHandler.js`, `controllers/authController.js`, `controllers/userController.js`, `routes/authRoutes.js`, `routes/userRoutes.js`, `models/User.js` (Phase 2) |
| 2 | **Diviti Bharadwaj** | Subjects & questions CRUD, search/filter/logical difficulty sort/pagination, streamed CSV import | `controllers/subjectController.js`, `controllers/questionController.js`, `routes/subjectRoutes.js`, `routes/questionRoutes.js`, `utils/csvStreams.js` (parser), `models/Subject.js` & `models/Question.js` (Phase 2) |
| 3 | **Gudivari Reddy Chathurya** | Quizzes CRUD, question selection, duration/marks, publish/unpublish, immutable version snapshots | `controllers/quizController.js`, `routes/quizRoutes.js`, `models/Quiz.js` & `models/QuizVersion.js` (Phase 2) |
| 4 | **Gurram Shravana Manikanta** | Attempts & answers, server-generated deadline, hidden answer keys, deadline enforcement, atomic submit | `controllers/attemptController.js`, `routes/attemptRoutes.js`, `models/Attempt.js` & `models/Answer.js` (Phase 2) |
| 5 | **Kadiyala Sama Kruthika** | Auto-grading, results CRUD & permissions, performance reports, streamed CSV export | `utils/grading.js`, `controllers/resultController.js`, `routes/resultRoutes.js`, `utils/csvStreams.js` (formatter), `models/Result.js` (Phase 2) |

---

## Required Environment Variables

No `.env.example` or hardcoded secrets are included. Create a local `.env` inside each phase folder you run:

### Phase 1 (`phase1-sqlite/.env`)
- `PORT` (integer `1`–`65535`, e.g. `4000`)
- `JWT_SECRET` (minimum 32 characters)
- `JWT_EXPIRES_IN` (e.g. `2h`)
- `SQLITE_DB_PATH` (e.g. `./data/quiz_portal.sqlite`)
- `LOG_DIR` (optional, default `logs`)
- `NODE_ENV` (optional, default `development`)

### Phase 2 (`phase2-mongodb/.env`)
- `PORT` (integer `1`–`65535`, e.g. `4001`)
- `JWT_SECRET` (minimum 32 characters)
- `JWT_EXPIRES_IN` (e.g. `2h`)
- `MONGODB_URL` (`mongodb://...` or `mongodb+srv://...`)
- `LOG_DIR` (optional, default `logs`)
- `NODE_ENV` (optional, default `development`)

---

## Setup & Run Commands

### Phase 1 — SQLite
```powershell
cd "phase1-sqlite"
npm install
npm start
```

### Phase 2 — MongoDB (Mongoose)
```powershell
cd "phase2-mongodb"
npm install
npm start
```

Users with `admin` or `instructor` roles should be added directly to the database (or created by an existing `admin` via `POST /api/users`). Public registration (`POST /api/auth/register`) creates `student` accounts only.

---

## Database Relationships

- **Phase 1 (SQLite — 10 tables, `PRAGMA foreign_keys = ON`):**
  `users`, `subjects`, `questions`, `quizzes`, `quiz_questions` (junction table), `quiz_versions`, `quiz_version_questions`, `attempts`, `answers`, `results` (`UNIQUE(attempt_id)`).
  - SQL `JOIN` endpoints: `GET /api/questions` & `GET /api/questions/:id` (`INNER JOIN subjects`, `users`), `GET /api/results` & `GET /api/results/:id` & CSV export (`INNER JOIN users`, `quizzes`, `attempts`).
- **Phase 2 (MongoDB — 8 Mongoose models):**
  `User`, `Subject`, `Question` (`difficultyRank` 1/2/3), `Quiz`, `QuizVersion`, `Attempt`, `Answer` (`unique { attemptId, versionQuestionId }`), `Result` (`unique attemptId`).
  - Uses `.populate()` on `Question`, `Quiz`, `QuizVersion`, `Attempt`, and `Result`.

---

## REST API Endpoint Table

All protected routes require `Authorization: Bearer <JWT>`.  
Standard response shape: `{ success, message, data, meta? }` or `{ success: false, error: { code, message, details? } }` (except `204` and CSV export).

| Method | Path | Roles | Purpose | Owner |
| --- | --- | --- | --- | --- |
| `GET` | `/health` | Public | Server & phase health check | K Umesh |
| `POST` | `/api/auth/register` | Public | Register `student` (blocks privileged roles) | K Umesh |
| `POST` | `/api/auth/login` | Public | Verify password & issue JWT | K Umesh |
| `GET` | `/api/auth/me` | Any auth | Current user profile | K Umesh |
| `GET/POST` | `/api/users` | `admin` | List / create users | K Umesh |
| `GET/PATCH` | `/api/users/:id` | `admin` or self | View / update profile (role/status admin-only) | K Umesh |
| `DELETE` | `/api/users/:id` | `admin` | Delete user (blocks self/referenced) | K Umesh |
| `GET` | `/api/subjects`, `/api/subjects/:id` | Any auth | List / get subjects | Diviti Bharadwaj |
| `POST/PATCH/DELETE` | `/api/subjects`, `/api/subjects/:id` | `admin`, `instructor` | Create / update / delete unreferenced subject | Diviti Bharadwaj |
| `GET` | `/api/questions` | `admin`, `instructor` | Search, filter, logical difficulty sort, paginate | Diviti Bharadwaj |
| `GET/POST/PATCH/DELETE` | `/api/questions`, `/api/questions/:id` | `admin`, owner `instructor` | Question bank CRUD | Diviti Bharadwaj |
| `POST` | `/api/questions/import` | `admin`, `instructor` | Streamed CSV import (`Content-Type: text/csv`) | Diviti Bharadwaj |
| `GET` | `/api/quizzes`, `/api/quizzes/:id` | Any auth | List / get quizzes (students: published summary only) | Gudivari Reddy Chathurya |
| `POST/PATCH/DELETE` | `/api/quizzes`, `/api/quizzes/:id` | `admin`, owner `instructor` | Draft quiz CRUD (optional `maxAttempts`, `409` edit published / delete with attempts) | Gudivari Reddy Chathurya |
| `PUT` | `/api/quizzes/:id/questions` | `admin`, owner `instructor` | Replace draft question selection & marks | Gudivari Reddy Chathurya |
| `POST` | `/api/quizzes/:id/publish`, `/unpublish` | `admin`, owner `instructor` | Freeze immutable version snapshot / unpublish | Gudivari Reddy Chathurya |
| `GET` | `/api/quizzes/:id/versions` | `admin`, owner `instructor` | List immutable quiz snapshots | Gudivari Reddy Chathurya |
| `POST` | `/api/quizzes/:quizId/attempts` | `student` | Start timed attempt (no answer keys returned; enforces `maxAttempts` across all versions) | Gurram Shravana Manikanta |
| `GET` | `/api/attempts`, `/api/attempts/:id` | Scoped auth | List / inspect attempts (auto-finalizes if expired) | Gurram Shravana Manikanta |
| `GET` | `/api/attempts/:id/questions` | Scoped auth | Snapshot questions without answer keys + saved answers (auto-finalizes if expired) | Gurram Shravana Manikanta |
| `PUT` | `/api/attempts/:id/answers` | Owner `student` | Save/update answer before deadline & submit | Gurram Shravana Manikanta |
| `POST` | `/api/attempts/:id/submit` | Owner `student` | Atomic submit/timeout & auto-grade once | Gurram Shravana Manikanta |
| `GET` | `/api/results`, `/api/results/:id` | Scoped auth | List / view graded results & breakdown | Kadiyala Sama Kruthika |
| `POST/PATCH/DELETE` | `/api/results`, `/api/results/:id` | `admin` | Server-grade missing result, remarks/regrade, delete | Kadiyala Sama Kruthika |
| `GET` | `/api/quizzes/:quizId/report` | `admin`, owner `instructor` | Average, high/low, pass rate, question accuracy | Kadiyala Sama Kruthika |
| `GET` | `/api/quizzes/:quizId/results/export` | `admin`, owner `instructor` | Streamed CSV result export (`text/csv`) | Kadiyala Sama Kruthika |

---

## Short Demo Sequence

1. Register as a student (`role: "admin"` → `403`). Log in as `admin`, `instructor1`, `instructor2`, `student1`, `student2`.
2. Query `GET /api/questions?sortBy=difficulty&order=asc` (`easy → medium → hard`), then stream `postman/sample-questions-import.csv` (`Content-Type: text/csv`) to `POST /api/questions/import`.
3. Create a draft quiz, verify empty publish returns `400`, attach questions, publish `v1`, verify editing while published returns `409`.
4. Start an attempt as `student1` (answer keys hidden), save answer, mutate bank question & republish as `v2`, submit `v1` attempt twice (first `200` graded against **`v1`** key; second `409`). Use `durationMinutes: 0.05` (~3s) to demo timer expiry (`409` late save, `timed_out` submit).
5. Check `student2` cannot view `student1`'s result (`403`), test forged `earnedMarks` block (`400`), view `GET /api/quizzes/:quizId/report`, and export streamed CSV from `GET /api/quizzes/:quizId/results/export`.

---

## Attempt Limits & Automatic Timer Expiry

- **Per-quiz `maxAttempts`:** Optional field on quizzes (`POST /api/quizzes`, `PATCH /api/quizzes/:id`) and frozen into each quiz version snapshot.
  - Omit or send `null` for **unlimited** attempts.
  - Send a positive integer (`>= 1`) to limit attempts **per `(quizId, studentId)` across all versions** (`v1`, `v2`, etc.) so republishing to fix a typo does not grant extra free retakes.
  - Exceeding the limit returns `409 MAX_ATTEMPTS_REACHED` with `details: { attemptsUsed, maxAttempts }`.
  - Non-integer or `< 1` values return `400 VALIDATION_ERROR`.
- **Automatic Timer Expiry:** Once an attempt's server-generated `deadline` passes, the server automatically finalizes it with `status: "timed_out"` and grades only saved on-time answers (`savedAt <= deadline`) — no manual `POST /api/attempts/:id/submit` call is required.
  - Runs on a `5000` ms background sweep in `server.js`, once at server startup, and lazily when accessing `getAttemptById`, `getAttemptQuestions`, or `startAttempt`.
  - Late answer writes via `PUT /api/attempts/:id/answers` return `409 ATTEMPT_EXPIRED` (or `409 ATTEMPT_ALREADY_FINALIZED` after the sweep finishes).
#   t e s t  
 