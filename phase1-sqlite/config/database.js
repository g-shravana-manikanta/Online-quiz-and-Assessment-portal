// Shared SQLite setup (Modules 2-3 style using open(), db.exec(), db.all(), db.get(), db.run())
// Foreign keys are explicitly enabled on the connection.

const fs = require("fs");
const path = require("path");
const sqlite3 = require("sqlite3");
const { open } = require("sqlite");
const { validateEnv } = require("./env");

let db = null;
let transactionQueue = Promise.resolve();

const initializeTables = async (database) => {
  await database.exec("PRAGMA foreign_keys = ON;");
  await database.exec("PRAGMA journal_mode = WAL;");

  await database.exec(`
    -- K Umesh: users table
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL CHECK (length(trim(name)) >= 2),
      email TEXT NOT NULL UNIQUE COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('admin', 'instructor', 'student')),
      is_active INTEGER NOT NULL DEFAULT 1 CHECK (is_active IN (0, 1)),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    -- Diviti Bharadwaj: subjects table
    CREATE TABLE IF NOT EXISTS subjects (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE COLLATE NOCASE,
      code TEXT NOT NULL UNIQUE COLLATE NOCASE,
      description TEXT NOT NULL DEFAULT '',
      created_by INTEGER,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE SET NULL
    );

    -- Diviti Bharadwaj: questions table
    CREATE TABLE IF NOT EXISTS questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      subject_id INTEGER NOT NULL,
      created_by INTEGER NOT NULL,
      text TEXT NOT NULL CHECK (length(trim(text)) >= 3),
      options_json TEXT NOT NULL,
      correct_option TEXT NOT NULL,
      difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
      tags_json TEXT NOT NULL DEFAULT '[]',
      usage_count INTEGER NOT NULL DEFAULT 0 CHECK (usage_count >= 0),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE RESTRICT,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
    );

    -- Gudivari Reddy Chathurya: quizzes table
    CREATE TABLE IF NOT EXISTS quizzes (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      title TEXT NOT NULL CHECK (length(trim(title)) >= 3),
      description TEXT NOT NULL DEFAULT '',
      subject_id INTEGER NOT NULL,
      created_by INTEGER NOT NULL,
      duration_minutes REAL NOT NULL CHECK (duration_minutes >= 0.02 AND duration_minutes <= 300),
      passing_percentage REAL NOT NULL DEFAULT 40 CHECK (passing_percentage >= 0 AND passing_percentage <= 100),
      max_attempts INTEGER CHECK (max_attempts IS NULL OR max_attempts >= 1),
      status TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published', 'unpublished')),
      current_version_id INTEGER,
      current_version_number INTEGER NOT NULL DEFAULT 0,
      total_marks REAL NOT NULL DEFAULT 0 CHECK (total_marks >= 0),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE RESTRICT,
      FOREIGN KEY (created_by) REFERENCES users(id) ON DELETE RESTRICT
    );

    -- Gudivari Reddy Chathurya: quiz_questions junction table
    CREATE TABLE IF NOT EXISTS quiz_questions (
      quiz_id INTEGER NOT NULL,
      question_id INTEGER NOT NULL,
      marks REAL NOT NULL CHECK (marks > 0),
      sort_order INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (quiz_id, question_id),
      FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE,
      FOREIGN KEY (question_id) REFERENCES questions(id) ON DELETE RESTRICT
    );

    -- Gudivari Reddy Chathurya: immutable quiz version snapshots
    CREATE TABLE IF NOT EXISTS quiz_versions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quiz_id INTEGER NOT NULL,
      version_number INTEGER NOT NULL,
      title TEXT NOT NULL,
      description TEXT NOT NULL DEFAULT '',
      duration_minutes REAL NOT NULL CHECK (duration_minutes >= 0.02 AND duration_minutes <= 300),
      passing_percentage REAL NOT NULL CHECK (passing_percentage >= 0 AND passing_percentage <= 100),
      max_attempts INTEGER CHECK (max_attempts IS NULL OR max_attempts >= 1),
      total_marks REAL NOT NULL CHECK (total_marks > 0),
      published_by INTEGER NOT NULL,
      published_at TEXT NOT NULL,
      UNIQUE (quiz_id, version_number),
      FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE CASCADE,
      FOREIGN KEY (published_by) REFERENCES users(id) ON DELETE RESTRICT
    );

    -- Gudivari Reddy Chathurya: frozen question copies inside each quiz version
    CREATE TABLE IF NOT EXISTS quiz_version_questions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quiz_version_id INTEGER NOT NULL,
      original_question_id INTEGER,
      subject_name TEXT NOT NULL,
      subject_code TEXT NOT NULL,
      text TEXT NOT NULL,
      options_json TEXT NOT NULL,
      correct_option TEXT NOT NULL,
      difficulty TEXT NOT NULL CHECK (difficulty IN ('easy', 'medium', 'hard')),
      marks REAL NOT NULL CHECK (marks > 0),
      sort_order INTEGER NOT NULL DEFAULT 0,
      FOREIGN KEY (quiz_version_id) REFERENCES quiz_versions(id) ON DELETE CASCADE
    );

    -- Gurram Shravana Manikanta: attempts table
    CREATE TABLE IF NOT EXISTS attempts (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      quiz_id INTEGER NOT NULL,
      quiz_version_id INTEGER NOT NULL,
      version_number INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      started_at TEXT NOT NULL,
      deadline TEXT NOT NULL,
      submitted_at TEXT,
      status TEXT NOT NULL DEFAULT 'in_progress' CHECK (status IN ('in_progress', 'submitted', 'timed_out')),
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE RESTRICT,
      FOREIGN KEY (quiz_version_id) REFERENCES quiz_versions(id) ON DELETE RESTRICT,
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE RESTRICT
    );

    -- Gurram Shravana Manikanta: answers table
    CREATE TABLE IF NOT EXISTS answers (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      attempt_id INTEGER NOT NULL,
      version_question_id INTEGER NOT NULL,
      selected_option TEXT NOT NULL,
      saved_at TEXT NOT NULL,
      UNIQUE (attempt_id, version_question_id),
      FOREIGN KEY (attempt_id) REFERENCES attempts(id) ON DELETE CASCADE,
      FOREIGN KEY (version_question_id) REFERENCES quiz_version_questions(id) ON DELETE RESTRICT
    );

    -- Kadiyala Sama Kruthika: results table (UNIQUE attempt_id stops duplicate results)
    CREATE TABLE IF NOT EXISTS results (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      attempt_id INTEGER NOT NULL UNIQUE,
      quiz_id INTEGER NOT NULL,
      quiz_version_id INTEGER NOT NULL,
      version_number INTEGER NOT NULL,
      student_id INTEGER NOT NULL,
      earned_marks REAL NOT NULL CHECK (earned_marks >= 0),
      total_marks REAL NOT NULL CHECK (total_marks > 0),
      percentage REAL NOT NULL CHECK (percentage >= 0 AND percentage <= 100),
      passing_percentage REAL NOT NULL CHECK (passing_percentage >= 0 AND passing_percentage <= 100),
      passed INTEGER NOT NULL CHECK (passed IN (0, 1)),
      correct_count INTEGER NOT NULL DEFAULT 0,
      incorrect_count INTEGER NOT NULL DEFAULT 0,
      unanswered_count INTEGER NOT NULL DEFAULT 0,
      breakdown_json TEXT NOT NULL DEFAULT '[]',
      remarks TEXT NOT NULL DEFAULT '',
      graded_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (attempt_id) REFERENCES attempts(id) ON DELETE RESTRICT,
      FOREIGN KEY (quiz_id) REFERENCES quizzes(id) ON DELETE RESTRICT,
      FOREIGN KEY (quiz_version_id) REFERENCES quiz_versions(id) ON DELETE RESTRICT,
      FOREIGN KEY (student_id) REFERENCES users(id) ON DELETE RESTRICT
    );

    CREATE INDEX IF NOT EXISTS idx_questions_subject ON questions(subject_id);
    CREATE INDEX IF NOT EXISTS idx_questions_difficulty ON questions(difficulty);
    CREATE INDEX IF NOT EXISTS idx_questions_created_by ON questions(created_by);
    CREATE INDEX IF NOT EXISTS idx_quizzes_created_by ON quizzes(created_by);
    CREATE INDEX IF NOT EXISTS idx_attempts_student ON attempts(student_id);
    CREATE INDEX IF NOT EXISTS idx_attempts_quiz ON attempts(quiz_id);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_attempts_one_in_progress
      ON attempts(quiz_id, student_id)
      WHERE status = 'in_progress';
    CREATE INDEX IF NOT EXISTS idx_results_quiz ON results(quiz_id);
    CREATE INDEX IF NOT EXISTS idx_results_student ON results(student_id);
  `);

  // Safe migration for existing SQLite files created before max_attempts existed.
  const quizColumns = await database.all("PRAGMA table_info(quizzes);");
  if (!quizColumns.some((col) => col.name === "max_attempts")) {
    await database.exec(
      "ALTER TABLE quizzes ADD COLUMN max_attempts INTEGER CHECK (max_attempts IS NULL OR max_attempts >= 1);"
    );
  }
  const versionColumns = await database.all("PRAGMA table_info(quiz_versions);");
  if (!versionColumns.some((col) => col.name === "max_attempts")) {
    await database.exec(
      "ALTER TABLE quiz_versions ADD COLUMN max_attempts INTEGER CHECK (max_attempts IS NULL OR max_attempts >= 1);"
    );
  }
};

const connectDatabase = async () => {
  if (db) {
    return db;
  }

  const config = validateEnv();
  await fs.promises.mkdir(path.dirname(config.dbPath), { recursive: true });

  db = await open({
    filename: config.dbPath,
    driver: sqlite3.Database,
  });

  await initializeTables(db);
  return db;
};

const getDb = () => {
  if (!db) {
    throw new Error("Database is not initialized yet.");
  }
  return db;
};

// Serializes BEGIN IMMEDIATE transactions on the single SQLite connection
// so concurrent submit requests cannot collide.
const withTransaction = async (work) => {
  const runTask = async () => {
    const database = getDb();
    await database.exec("BEGIN IMMEDIATE;");
    try {
      const value = await work(database);
      await database.exec("COMMIT;");
      return value;
    } catch (error) {
      await database.exec("ROLLBACK;");
      throw error;
    }
  };

  const resultPromise = transactionQueue.then(runTask, runTask);
  transactionQueue = resultPromise.catch(() => {});
  return resultPromise;
};

const closeDatabase = async () => {
  if (db) {
    await db.close();
    db = null;
  }
};

module.exports = {
  connectDatabase,
  getDb,
  withTransaction,
  closeDatabase,
};
