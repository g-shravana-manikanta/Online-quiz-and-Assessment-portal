// Module Owner: Kadiyala Sama Kruthika
// Results CRUD (with SQL JOIN), quiz performance report, and streamed CSV export pipeline.

const { Readable } = require("stream");
const { pipeline } = require("stream/promises");
const { getDb } = require("../config/database");
const { gradeAttempt, roundTwo } = require("../utils/grading");
const { createCsvFormatterStream } = require("../utils/csvStreams");
const { parsePositiveInt, safeJsonParse } = require("../utils/validators");
const {
  sendError,
  isOwnerOrAdmin,
  canViewStudentRecord,
  formatResult,
} = require("../utils/helpers");

const CSV_COLUMNS = [
  { key: "resultId", label: "Result ID" },
  { key: "quizTitle", label: "Quiz Title" },
  { key: "versionNumber", label: "Version" },
  { key: "attemptId", label: "Attempt ID" },
  { key: "attemptStatus", label: "Attempt Status" },
  { key: "studentName", label: "Student Name" },
  { key: "studentEmail", label: "Student Email" },
  { key: "earnedMarks", label: "Earned Marks" },
  { key: "totalMarks", label: "Total Marks" },
  { key: "percentage", label: "Percentage" },
  { key: "passingPercentage", label: "Passing Percentage" },
  { key: "passed", label: "Status" },
  { key: "correctCount", label: "Correct" },
  { key: "incorrectCount", label: "Incorrect" },
  { key: "unansweredCount", label: "Unanswered" },
  { key: "startedAt", label: "Started At" },
  { key: "submittedAt", label: "Submitted At" },
  { key: "gradedAt", label: "Graded At" },
  { key: "remarks", label: "Remarks" },
];

const getJoinedResultById = async (resultId) => {
  const db = getDb();
  return db.get(
    `SELECT
       r.*,
       u.name AS student_name,
       u.email AS student_email,
       qz.title AS quiz_title,
       qz.created_by AS quiz_owner_id,
       a.status AS attempt_status,
       a.started_at,
       a.submitted_at
     FROM results r
     INNER JOIN users u ON r.student_id = u.id
     INNER JOIN quizzes qz ON r.quiz_id = qz.id
     INNER JOIN attempts a ON r.attempt_id = a.id
     WHERE r.id = ?`,
    [resultId]
  );
};

const getAllResults = async (request, response, next) => {
  try {
    const page = parsePositiveInt(request.query.page, 1);
    const limit = parsePositiveInt(request.query.limit, 10);
    const quizId =
      request.query.quizId !== undefined && request.query.quizId !== ""
        ? parsePositiveInt(request.query.quizId, null)
        : null;
    const requestedStudentId =
      request.query.studentId !== undefined && request.query.studentId !== ""
        ? parsePositiveInt(request.query.studentId, null)
        : null;

    if (page === null || limit === null || limit > 100) {
      return sendError(response, 400, "VALIDATION_ERROR", "page must be >= 1 and limit between 1 and 100.");
    }
    if (request.query.quizId && quizId === null) {
      return sendError(response, 400, "VALIDATION_ERROR", "quizId must be a positive integer.");
    }
    if (request.query.studentId && requestedStudentId === null) {
      return sendError(response, 400, "VALIDATION_ERROR", "studentId must be a positive integer.");
    }

    const conditions = [];
    const params = [];

    if (request.user.role === "student") {
      if (requestedStudentId && requestedStudentId !== request.user.id) {
        return sendError(response, 403, "FORBIDDEN", "Students can only view their own results.");
      }
      conditions.push("r.student_id = ?");
      params.push(request.user.id);
    } else if (request.user.role === "instructor") {
      conditions.push("qz.created_by = ?");
      params.push(request.user.id);
      if (requestedStudentId !== null) {
        conditions.push("r.student_id = ?");
        params.push(requestedStudentId);
      }
    } else if (requestedStudentId !== null) {
      conditions.push("r.student_id = ?");
      params.push(requestedStudentId);
    }

    if (quizId !== null) {
      conditions.push("r.quiz_id = ?");
      params.push(quizId);
    }
    if (request.query.passed === "true") {
      conditions.push("r.passed = 1");
    } else if (request.query.passed === "false") {
      conditions.push("r.passed = 0");
    } else if (request.query.passed !== undefined && request.query.passed !== "") {
      return sendError(response, 400, "VALIDATION_ERROR", "passed must be 'true' or 'false'.");
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const offset = (page - 1) * limit;
    const db = getDb();

    const countRow = await db.get(
      `SELECT COUNT(*) AS total
       FROM results r
       INNER JOIN quizzes qz ON r.quiz_id = qz.id
       ${whereSql}`,
      params
    );

    const rows = await db.all(
      `SELECT
         r.*,
         u.name AS student_name,
         u.email AS student_email,
         qz.title AS quiz_title,
         qz.created_by AS quiz_owner_id,
         a.status AS attempt_status,
         a.started_at,
         a.submitted_at
       FROM results r
       INNER JOIN users u ON r.student_id = u.id
       INNER JOIN quizzes qz ON r.quiz_id = qz.id
       INNER JOIN attempts a ON r.attempt_id = a.id
       ${whereSql}
       ORDER BY r.graded_at DESC, r.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return response.status(200).json({
      success: true,
      message: "Results fetched successfully.",
      data: rows.map((row) => formatResult(row, false)),
      meta: {
        page,
        limit,
        total: countRow.total,
        totalPages: Math.ceil(countRow.total / limit) || 1,
      },
    });
  } catch (error) {
    return next(error);
  }
};

const getResultById = async (request, response, next) => {
  try {
    const row = await getJoinedResultById(request.params.id);
    if (!row) {
      return sendError(response, 404, "RESULT_NOT_FOUND", "Result not found.");
    }
    if (!canViewStudentRecord(request.user, row.student_id, row.quiz_owner_id)) {
      return sendError(response, 403, "FORBIDDEN", "You do not have permission to view this result.");
    }

    return response.status(200).json({
      success: true,
      message: "Result fetched successfully.",
      data: formatResult(row, true),
    });
  } catch (error) {
    return next(error);
  }
};

const createResult = async (request, response, next) => {
  try {
    const { attemptId, remarks = "" } = request.body || {};
    const parsedAttemptId = parsePositiveInt(attemptId, null);
    if (parsedAttemptId === null) {
      return sendError(response, 400, "VALIDATION_ERROR", "Valid positive integer attemptId is required.");
    }

    const db = getDb();
    const attempt = await db.get("SELECT * FROM attempts WHERE id = ?", [parsedAttemptId]);
    if (!attempt) {
      return sendError(response, 404, "ATTEMPT_NOT_FOUND", "Attempt not found.");
    }
    if (attempt.status === "in_progress") {
      return sendError(response, 409, "ATTEMPT_IN_PROGRESS", "Finalize attempt before creating a result.");
    }

    const existing = await db.get("SELECT id FROM results WHERE attempt_id = ?", [attempt.id]);
    if (existing) {
      return sendError(response, 409, "RESULT_EXISTS", "A result already exists for this attempt.");
    }

    const version = await db.get("SELECT * FROM quiz_versions WHERE id = ?", [
      attempt.quiz_version_id,
    ]);
    const versionQuestionRows = await db.all(
      `SELECT * FROM quiz_version_questions
       WHERE quiz_version_id = ?
       ORDER BY sort_order ASC, id ASC`,
      [attempt.quiz_version_id]
    );
    const answerRows = await db.all(
      "SELECT version_question_id, selected_option, saved_at FROM answers WHERE attempt_id = ?",
      [attempt.id]
    );

    const graded = gradeAttempt(
      versionQuestionRows.map((q) => ({
        id: q.id,
        originalQuestionId: q.original_question_id,
        text: q.text,
        correctOption: q.correct_option,
        marks: q.marks,
      })),
      answerRows.map((a) => ({
        versionQuestionId: a.version_question_id,
        selectedOption: a.selected_option,
        savedAt: a.saved_at,
      })),
      attempt.deadline,
      version.passing_percentage
    );

    const now = new Date().toISOString();
    const insertResult = await db.run(
      `INSERT INTO results (
         attempt_id, quiz_id, quiz_version_id, version_number, student_id,
         earned_marks, total_marks, percentage, passing_percentage, passed,
         correct_count, incorrect_count, unanswered_count, breakdown_json,
         remarks, graded_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      [
        attempt.id,
        attempt.quiz_id,
        attempt.quiz_version_id,
        attempt.version_number,
        attempt.student_id,
        graded.earnedMarks,
        graded.totalMarks,
        graded.percentage,
        graded.passingPercentage,
        graded.passed ? 1 : 0,
        graded.correctCount,
        graded.incorrectCount,
        graded.unansweredCount,
        JSON.stringify(graded.breakdown),
        typeof remarks === "string" ? remarks.trim() : "",
        now,
        now,
      ]
    );

    const createdRow = await getJoinedResultById(insertResult.lastID);
    return response.status(201).json({
      success: true,
      message: "Result created from server-side grading.",
      data: formatResult(createdRow, true),
    });
  } catch (error) {
    return next(error);
  }
};

const updateResult = async (request, response, next) => {
  try {
    const db = getDb();
    const existing = await getJoinedResultById(request.params.id);
    if (!existing) {
      return sendError(response, 404, "RESULT_NOT_FOUND", "Result not found.");
    }

    const body = request.body || {};
    const blockedFields = [
      "earnedMarks",
      "totalMarks",
      "percentage",
      "passed",
      "correctCount",
      "incorrectCount",
      "unansweredCount",
    ];
    for (const field of blockedFields) {
      if (body[field] !== undefined) {
        return sendError(
          response,
          400,
          "SCORE_OVERRIDE_FORBIDDEN",
          `Field '${field}' cannot be manually overwritten. Use { "regrade": true }.`
        );
      }
    }

    const fields = [];
    const params = [];

    if (body.remarks !== undefined) {
      if (typeof body.remarks !== "string") {
        return sendError(response, 400, "VALIDATION_ERROR", "remarks must be a string.");
      }
      fields.push("remarks = ?");
      params.push(body.remarks.trim());
    }

    if (body.regrade === true) {
      const attempt = await db.get("SELECT * FROM attempts WHERE id = ?", [existing.attempt_id]);
      const version = await db.get("SELECT * FROM quiz_versions WHERE id = ?", [
        existing.quiz_version_id,
      ]);
      const versionQuestionRows = await db.all(
        `SELECT * FROM quiz_version_questions
         WHERE quiz_version_id = ?
         ORDER BY sort_order ASC, id ASC`,
        [existing.quiz_version_id]
      );
      const answerRows = await db.all(
        "SELECT version_question_id, selected_option, saved_at FROM answers WHERE attempt_id = ?",
        [existing.attempt_id]
      );

      const graded = gradeAttempt(
        versionQuestionRows.map((q) => ({
          id: q.id,
          originalQuestionId: q.original_question_id,
          text: q.text,
          correctOption: q.correct_option,
          marks: q.marks,
        })),
        answerRows.map((a) => ({
          versionQuestionId: a.version_question_id,
          selectedOption: a.selected_option,
          savedAt: a.saved_at,
        })),
        attempt.deadline,
        version.passing_percentage
      );

      fields.push(
        "earned_marks = ?",
        "total_marks = ?",
        "percentage = ?",
        "passing_percentage = ?",
        "passed = ?",
        "correct_count = ?",
        "incorrect_count = ?",
        "unanswered_count = ?",
        "breakdown_json = ?"
      );
      params.push(
        graded.earnedMarks,
        graded.totalMarks,
        graded.percentage,
        graded.passingPercentage,
        graded.passed ? 1 : 0,
        graded.correctCount,
        graded.incorrectCount,
        graded.unansweredCount,
        JSON.stringify(graded.breakdown)
      );
    }

    if (fields.length > 0) {
      fields.push("updated_at = ?");
      params.push(new Date().toISOString(), request.params.id);
      await db.run(`UPDATE results SET ${fields.join(", ")} WHERE id = ?`, params);
    }

    const updated = await getJoinedResultById(request.params.id);
    return response.status(200).json({
      success: true,
      message: "Result updated successfully.",
      data: formatResult(updated, true),
    });
  } catch (error) {
    return next(error);
  }
};

const deleteResult = async (request, response, next) => {
  try {
    const db = getDb();
    const existing = await db.get("SELECT id FROM results WHERE id = ?", [request.params.id]);
    if (!existing) {
      return sendError(response, 404, "RESULT_NOT_FOUND", "Result not found.");
    }

    await db.run("DELETE FROM results WHERE id = ?", [request.params.id]);
    return response.status(204).send();
  } catch (error) {
    return next(error);
  }
};

const getQuizReport = async (request, response, next) => {
  try {
    const db = getDb();
    const quizId = request.params.quizId;
    const quiz = await db.get("SELECT * FROM quizzes WHERE id = ?", [quizId]);
    if (!quiz) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, quiz.created_by)) {
      return sendError(response, 403, "FORBIDDEN", "You can only view reports for your own quizzes.");
    }

    const attemptStats = await db.get(
      `SELECT
         COUNT(*) AS total_attempts,
         SUM(CASE WHEN status = 'submitted' THEN 1 ELSE 0 END) AS submitted_attempts,
         SUM(CASE WHEN status = 'timed_out' THEN 1 ELSE 0 END) AS timed_out_attempts,
         SUM(CASE WHEN status = 'in_progress' THEN 1 ELSE 0 END) AS in_progress_attempts
       FROM attempts
       WHERE quiz_id = ?`,
      [quizId]
    );

    const summary = await db.get(
      `SELECT
         COUNT(*) AS total_results,
         AVG(earned_marks) AS avg_score,
         AVG(percentage) AS avg_percentage,
         MAX(earned_marks) AS highest_score,
         MIN(earned_marks) AS lowest_score,
         SUM(CASE WHEN passed = 1 THEN 1 ELSE 0 END) AS pass_count,
         SUM(CASE WHEN passed = 0 THEN 1 ELSE 0 END) AS fail_count
       FROM results
       WHERE quiz_id = ?`,
      [quizId]
    );

    const breakdownRows = await db.all("SELECT breakdown_json FROM results WHERE quiz_id = ?", [
      quizId,
    ]);
    const statsMap = new Map();

    for (const row of breakdownRows) {
      const list = safeJsonParse(row.breakdown_json, []);
      for (const item of list) {
        const key = String(item.originalQuestionId || item.questionText);
        if (!statsMap.has(key)) {
          statsMap.set(key, {
            originalQuestionId: item.originalQuestionId,
            questionText: item.questionText,
            totalEvaluated: 0,
            correctCount: 0,
            incorrectCount: 0,
            unansweredCount: 0,
          });
        }
        const stat = statsMap.get(key);
        stat.totalEvaluated += 1;
        if (item.selectedOption === null) {
          stat.unansweredCount += 1;
        } else if (item.isCorrect) {
          stat.correctCount += 1;
        } else {
          stat.incorrectCount += 1;
        }
      }
    }

    const totalResults = summary.total_results || 0;
    const passCount = summary.pass_count || 0;
    const failCount = summary.fail_count || 0;

    return response.status(200).json({
      success: true,
      message: "Quiz performance report generated successfully.",
      data: {
        quiz: {
          id: quiz.id,
          title: quiz.title,
          status: quiz.status,
          currentVersionNumber: quiz.current_version_number,
          passingPercentage: quiz.passing_percentage,
          totalMarks: quiz.total_marks,
        },
        totalAttempts: attemptStats.total_attempts || 0,
        submittedAttempts: attemptStats.submitted_attempts || 0,
        timedOutAttempts: attemptStats.timed_out_attempts || 0,
        inProgressAttempts: attemptStats.in_progress_attempts || 0,
        totalResults,
        averageScore: totalResults > 0 ? roundTwo(summary.avg_score) : 0,
        averagePercentage: totalResults > 0 ? roundTwo(summary.avg_percentage) : 0,
        highestScore: totalResults > 0 ? roundTwo(summary.highest_score) : 0,
        lowestScore: totalResults > 0 ? roundTwo(summary.lowest_score) : 0,
        passCount,
        failCount,
        passRate: totalResults > 0 ? roundTwo((passCount / totalResults) * 100) : 0,
        questionAccuracy: Array.from(statsMap.values()).map((stat) => ({
          ...stat,
          accuracyPercentage:
            stat.totalEvaluated > 0
              ? roundTwo((stat.correctCount / stat.totalEvaluated) * 100)
              : 0,
        })),
      },
    });
  } catch (error) {
    return next(error);
  }
};

async function* streamQuizResults(quizId) {
  const db = getDb();
  let lastId = 0;

  while (true) {
    const rows = await db.all(
      `SELECT
         r.*,
         u.name AS student_name,
         u.email AS student_email,
         qz.title AS quiz_title,
         a.status AS attempt_status,
         a.started_at,
         a.submitted_at
       FROM results r
       INNER JOIN users u ON r.student_id = u.id
       INNER JOIN quizzes qz ON r.quiz_id = qz.id
       INNER JOIN attempts a ON r.attempt_id = a.id
       WHERE r.quiz_id = ? AND r.id > ?
       ORDER BY r.id ASC
       LIMIT 100`,
      [quizId, lastId]
    );

    if (rows.length === 0) {
      break;
    }

    for (const row of rows) {
      yield {
        resultId: row.id,
        quizTitle: row.quiz_title,
        versionNumber: row.version_number,
        attemptId: row.attempt_id,
        attemptStatus: row.attempt_status,
        studentName: row.student_name,
        studentEmail: row.student_email,
        earnedMarks: row.earned_marks,
        totalMarks: row.total_marks,
        percentage: row.percentage,
        passingPercentage: row.passing_percentage,
        passed: row.passed === 1 ? "PASS" : "FAIL",
        correctCount: row.correct_count,
        incorrectCount: row.incorrect_count,
        unansweredCount: row.unanswered_count,
        startedAt: row.started_at,
        submittedAt: row.submitted_at || "",
        gradedAt: row.graded_at,
        remarks: row.remarks || "",
      };
      lastId = row.id;
    }
  }
}

const exportQuizResultsCsv = async (request, response, next) => {
  try {
    const db = getDb();
    const quizId = request.params.quizId;
    const quiz = await db.get("SELECT id, created_by FROM quizzes WHERE id = ?", [quizId]);
    if (!quiz) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, quiz.created_by)) {
      return sendError(response, 403, "FORBIDDEN", "You can only export results for your own quizzes.");
    }

    response.setHeader("Content-Type", "text/csv; charset=utf-8");
    response.setHeader("Content-Disposition", `attachment; filename="quiz-${quizId}-results.csv"`);

    const readableStream = Readable.from(streamQuizResults(quizId), { objectMode: true });
    const csvTransform = createCsvFormatterStream(CSV_COLUMNS);
    await pipeline(readableStream, csvTransform, response);
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getAllResults,
  getResultById,
  createResult,
  updateResult,
  deleteResult,
  getQuizReport,
  exportQuizResultsCsv,
};
