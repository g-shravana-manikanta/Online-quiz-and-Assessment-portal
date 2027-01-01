// Module Owner: Gurram Shravana Manikanta
// Attempts & Answers: server-generated deadline, answer keys hidden, version-frozen grading,
// and serialized atomic submission preventing duplicate/concurrent results.

const { getDb, withTransaction } = require("../config/database");
const { gradeAttempt } = require("../utils/grading");
const { isNonEmptyString, parsePositiveInt, safeJsonParse } = require("../utils/validators");
const { sendError, canViewStudentRecord, formatResult } = require("../utils/helpers");

const formatAttempt = (row) => ({
  id: row.id,
  quizId: row.quiz_id,
  quizTitle: row.quiz_title,
  quizOwnerId: row.quiz_owner_id,
  quizVersionId: row.quiz_version_id,
  versionNumber: row.version_number,
  studentId: row.student_id,
  studentName: row.student_name,
  studentEmail: row.student_email,
  startedAt: row.started_at,
  deadline: row.deadline,
  submittedAt: row.submitted_at,
  status: row.status,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const getAttemptRowById = async (attemptId) => {
  const db = getDb();
  return db.get(
    `SELECT
       a.*,
       qz.title AS quiz_title,
       qz.created_by AS quiz_owner_id,
       u.name AS student_name,
       u.email AS student_email
     FROM attempts a
     INNER JOIN quizzes qz ON a.quiz_id = qz.id
     INNER JOIN users u ON a.student_id = u.id
     WHERE a.id = ?`,
    [attemptId]
  );
};

// Explicitly omit correct_option when sending questions to students.
const formatQuestionsWithoutKeys = (questionRows, answerRows = []) => {
  const savedMap = new Map();
  for (const ans of answerRows) {
    savedMap.set(ans.version_question_id, {
      selectedOption: ans.selected_option,
      savedAt: ans.saved_at,
    });
  }

  return questionRows.map((row) => ({
    questionId: row.id,
    originalQuestionId: row.original_question_id,
    subjectName: row.subject_name,
    subjectCode: row.subject_code,
    text: row.text,
    options: safeJsonParse(row.options_json, []),
    difficulty: row.difficulty,
    marks: row.marks,
    sortOrder: row.sort_order,
    savedAnswer: savedMap.get(row.id) || null,
  }));
};

const startAttempt = async (request, response, next) => {
  try {
    const db = getDb();
    const quizId = request.params.quizId;
    const quiz = await db.get("SELECT * FROM quizzes WHERE id = ?", [quizId]);

    if (!quiz) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (quiz.status !== "published" || !quiz.current_version_id) {
      return sendError(response, 409, "QUIZ_NOT_PUBLISHED", "Only published quizzes can be attempted.");
    }

    const active = await db.get(
      `SELECT id, deadline FROM attempts
       WHERE quiz_id = ? AND student_id = ? AND status = 'in_progress'
       LIMIT 1`,
      [quizId, request.user.id]
    );
    if (active) {
      if (Date.now() > new Date(active.deadline).getTime()) {
        await finalizeAttempt(active.id, null);
      } else {
        return sendError(
          response,
          409,
          "ACTIVE_ATTEMPT_EXISTS",
          "You already have an in-progress attempt for this quiz.",
          { attemptId: active.id, deadline: active.deadline }
        );
      }
    }

    // Enforce per-quiz maxAttempts across all versions (null means unlimited).
    if (quiz.max_attempts !== null && quiz.max_attempts !== undefined) {
      const attemptCountRow = await db.get(
        "SELECT COUNT(*) AS count FROM attempts WHERE quiz_id = ? AND student_id = ?",
        [quizId, request.user.id]
      );
      if (attemptCountRow.count >= quiz.max_attempts) {
        return sendError(
          response,
          409,
          "MAX_ATTEMPTS_REACHED",
          `Maximum allowed attempts (${quiz.max_attempts}) reached for this quiz.`,
          { attemptsUsed: attemptCountRow.count, maxAttempts: quiz.max_attempts }
        );
      }
    }

    const version = await db.get("SELECT * FROM quiz_versions WHERE id = ?", [
      quiz.current_version_id,
    ]);
    const startedDate = new Date();
    const deadlineDate = new Date(
      startedDate.getTime() + Number(version.duration_minutes) * 60 * 1000
    );
    const startedAt = startedDate.toISOString();
    const deadline = deadlineDate.toISOString();

    let insertResult;
    try {
      insertResult = await db.run(
        `INSERT INTO attempts (
           quiz_id, quiz_version_id, version_number, student_id,
           started_at, deadline, submitted_at, status, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, NULL, 'in_progress', ?, ?)`,
        [quizId, version.id, version.version_number, request.user.id, startedAt, deadline, startedAt, startedAt]
      );
    } catch (insertError) {
      if (
        typeof insertError.code === "string" &&
        insertError.code.startsWith("SQLITE_CONSTRAINT") &&
        insertError.message &&
        insertError.message.includes("UNIQUE")
      ) {
        const existingActive = await db.get(
          `SELECT id, deadline FROM attempts
           WHERE quiz_id = ? AND student_id = ? AND status = 'in_progress'
           LIMIT 1`,
          [quizId, request.user.id]
        );
        const details = existingActive
          ? { attemptId: existingActive.id, deadline: existingActive.deadline }
          : undefined;
        return sendError(
          response,
          409,
          "ACTIVE_ATTEMPT_EXISTS",
          "You already have an in-progress attempt for this quiz.",
          details
        );
      }
      throw insertError;
    }

    const attemptRow = await getAttemptRowById(insertResult.lastID);
    const versionQuestions = await db.all(
      `SELECT * FROM quiz_version_questions
       WHERE quiz_version_id = ?
       ORDER BY sort_order ASC, id ASC`,
      [version.id]
    );

    return response.status(201).json({
      success: true,
      message: "Quiz attempt started successfully.",
      data: {
        attempt: formatAttempt(attemptRow),
        questions: formatQuestionsWithoutKeys(versionQuestions),
      },
    });
  } catch (error) {
    return next(error);
  }
};

const getAllAttempts = async (request, response, next) => {
  try {
    const page = parsePositiveInt(request.query.page, 1);
    const limit = parsePositiveInt(request.query.limit, 10);
    const quizId =
      request.query.quizId !== undefined && request.query.quizId !== ""
        ? parsePositiveInt(request.query.quizId, null)
        : null;

    if (page === null || limit === null || limit > 100) {
      return sendError(response, 400, "VALIDATION_ERROR", "page must be >= 1 and limit between 1 and 100.");
    }
    if (request.query.quizId && quizId === null) {
      return sendError(response, 400, "VALIDATION_ERROR", "quizId must be a positive integer.");
    }

    const conditions = [];
    const params = [];

    if (request.user.role === "student") {
      conditions.push("a.student_id = ?");
      params.push(request.user.id);
    } else if (request.user.role === "instructor") {
      conditions.push("qz.created_by = ?");
      params.push(request.user.id);
    }

    if (quizId !== null) {
      conditions.push("a.quiz_id = ?");
      params.push(quizId);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const offset = (page - 1) * limit;
    const db = getDb();

    const countRow = await db.get(
      `SELECT COUNT(*) AS total
       FROM attempts a
       INNER JOIN quizzes qz ON a.quiz_id = qz.id
       ${whereSql}`,
      params
    );

    const rows = await db.all(
      `SELECT
         a.*,
         qz.title AS quiz_title,
         qz.created_by AS quiz_owner_id,
         u.name AS student_name,
         u.email AS student_email
       FROM attempts a
       INNER JOIN quizzes qz ON a.quiz_id = qz.id
       INNER JOIN users u ON a.student_id = u.id
       ${whereSql}
       ORDER BY a.started_at DESC, a.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return response.status(200).json({
      success: true,
      message: "Attempts fetched successfully.",
      data: rows.map(formatAttempt),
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

const getAttemptById = async (request, response, next) => {
  try {
    await finalizeAttemptIfExpired(request.params.id);
    const row = await getAttemptRowById(request.params.id);
    if (!row) {
      return sendError(response, 404, "ATTEMPT_NOT_FOUND", "Attempt not found.");
    }
    if (!canViewStudentRecord(request.user, row.student_id, row.quiz_owner_id)) {
      return sendError(response, 403, "FORBIDDEN", "You do not have permission to view this attempt.");
    }

    return response.status(200).json({
      success: true,
      message: "Attempt fetched successfully.",
      data: formatAttempt(row),
    });
  } catch (error) {
    return next(error);
  }
};

const getAttemptQuestions = async (request, response, next) => {
  try {
    await finalizeAttemptIfExpired(request.params.id);
    const row = await getAttemptRowById(request.params.id);
    if (!row) {
      return sendError(response, 404, "ATTEMPT_NOT_FOUND", "Attempt not found.");
    }
    if (!canViewStudentRecord(request.user, row.student_id, row.quiz_owner_id)) {
      return sendError(response, 403, "FORBIDDEN", "You do not have permission to view these questions.");
    }

    const db = getDb();
    const versionQuestions = await db.all(
      `SELECT * FROM quiz_version_questions
       WHERE quiz_version_id = ?
       ORDER BY sort_order ASC, id ASC`,
      [row.quiz_version_id]
    );
    const savedAnswers = await db.all(
      "SELECT version_question_id, selected_option, saved_at FROM answers WHERE attempt_id = ?",
      [row.id]
    );

    return response.status(200).json({
      success: true,
      message: "Attempt questions fetched successfully.",
      data: {
        attemptId: row.id,
        quizId: row.quiz_id,
        versionNumber: row.version_number,
        status: row.status,
        startedAt: row.started_at,
        deadline: row.deadline,
        isExpired: Date.now() > new Date(row.deadline).getTime(),
        questions: formatQuestionsWithoutKeys(versionQuestions, savedAnswers),
      },
    });
  } catch (error) {
    return next(error);
  }
};

const saveAnswer = async (request, response, next) => {
  try {
    const db = getDb();
    const attempt = await getAttemptRowById(request.params.id);
    if (!attempt) {
      return sendError(response, 404, "ATTEMPT_NOT_FOUND", "Attempt not found.");
    }
    if (attempt.student_id !== request.user.id) {
      return sendError(response, 403, "FORBIDDEN", "You can only save answers for your own attempt.");
    }
    if (attempt.status !== "in_progress") {
      return sendError(
        response,
        409,
        "ATTEMPT_ALREADY_FINALIZED",
        `Cannot modify answers after attempt is '${attempt.status}'.`
      );
    }

    const nowDate = new Date();
    if (nowDate.getTime() > new Date(attempt.deadline).getTime()) {
      return sendError(
        response,
        409,
        "ATTEMPT_EXPIRED",
        "The attempt deadline has passed. Answers can no longer be saved."
      );
    }

    const { questionId, selectedOption } = request.body || {};
    const parsedQuestionId = parsePositiveInt(questionId, null);
    if (parsedQuestionId === null) {
      return sendError(response, 400, "VALIDATION_ERROR", "Valid positive integer questionId is required.");
    }
    if (!isNonEmptyString(selectedOption, 1)) {
      return sendError(response, 400, "VALIDATION_ERROR", "selectedOption is required.");
    }

    const versionQuestion = await db.get(
      `SELECT id, options_json FROM quiz_version_questions
       WHERE id = ? AND quiz_version_id = ?`,
      [parsedQuestionId, attempt.quiz_version_id]
    );
    if (!versionQuestion) {
      return sendError(
        response,
        400,
        "INVALID_QUESTION",
        "This question does not belong to the attempt quiz version."
      );
    }

    const options = safeJsonParse(versionQuestion.options_json, []);
    const trimmedOption = selectedOption.trim();
    if (!options.includes(trimmedOption)) {
      return sendError(
        response,
        400,
        "INVALID_OPTION",
        "selectedOption does not match any valid choice for this question."
      );
    }

    const savedAt = nowDate.toISOString();
    await db.run(
      `INSERT INTO answers (attempt_id, version_question_id, selected_option, saved_at)
       VALUES (?, ?, ?, ?)
       ON CONFLICT(attempt_id, version_question_id)
       DO UPDATE SET selected_option = excluded.selected_option, saved_at = excluded.saved_at`,
      [attempt.id, versionQuestion.id, trimmedOption, savedAt]
    );

    return response.status(200).json({
      success: true,
      message: "Answer saved successfully.",
      data: {
        attemptId: attempt.id,
        questionId: versionQuestion.id,
        selectedOption: trimmedOption,
        savedAt,
      },
    });
  } catch (error) {
    return next(error);
  }
};

// Finalizes and grades one attempt atomically.
// When requestingUser is null (auto-expiry), only finalizes expired in_progress attempts.
const finalizeAttempt = async (attemptId, requestingUser = null) => {
  const nowIso = new Date().toISOString();
  const nowMs = new Date(nowIso).getTime();

  return withTransaction(async (database) => {
    const attempt = await database.get("SELECT * FROM attempts WHERE id = ?", [attemptId]);
    if (!attempt) {
      return { ok: false, status: 404, code: "ATTEMPT_NOT_FOUND", message: "Attempt not found." };
    }
    if (requestingUser && attempt.student_id !== requestingUser.id) {
      return {
        ok: false,
        status: 403,
        code: "FORBIDDEN",
        message: "You can only submit your own attempt.",
      };
    }
    if (attempt.status !== "in_progress") {
      return {
        ok: false,
        status: 409,
        code: "ATTEMPT_ALREADY_FINALIZED",
        message: `Attempt has already been finalized with status '${attempt.status}'.`,
      };
    }

    const isExpired = nowMs > new Date(attempt.deadline).getTime();
    if (!requestingUser && !isExpired) {
      return { ok: false, status: 200, code: "NOT_EXPIRED", message: "Attempt is still active." };
    }

    const finalStatus = isExpired ? "timed_out" : "submitted";
    const updateResult = await database.run(
      `UPDATE attempts
       SET status = ?, submitted_at = ?, updated_at = ?
       WHERE id = ? AND status = 'in_progress'`,
      [finalStatus, nowIso, nowIso, attemptId]
    );
    if (updateResult.changes !== 1) {
      return {
        ok: false,
        status: 409,
        code: "ATTEMPT_ALREADY_FINALIZED",
        message: "Attempt was already submitted concurrently.",
      };
    }

    const version = await database.get("SELECT * FROM quiz_versions WHERE id = ?", [
      attempt.quiz_version_id,
    ]);
    const versionQuestionRows = await database.all(
      `SELECT * FROM quiz_version_questions
       WHERE quiz_version_id = ?
       ORDER BY sort_order ASC, id ASC`,
      [attempt.quiz_version_id]
    );
    const answerRows = await database.all(
      "SELECT version_question_id, selected_option, saved_at FROM answers WHERE attempt_id = ?",
      [attemptId]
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

    const resultInsert = await database.run(
      `INSERT INTO results (
         attempt_id, quiz_id, quiz_version_id, version_number, student_id,
         earned_marks, total_marks, percentage, passing_percentage, passed,
         correct_count, incorrect_count, unanswered_count, breakdown_json,
         remarks, graded_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', ?, ?)`,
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
        nowIso,
        nowIso,
      ]
    );

    return { ok: true, resultId: resultInsert.lastID, finalStatus };
  });
};

const finalizeAttemptIfExpired = async (attemptId) => {
  const db = getDb();
  const attempt = await db.get("SELECT id, status, deadline FROM attempts WHERE id = ?", [
    attemptId,
  ]);
  if (
    attempt &&
    attempt.status === "in_progress" &&
    Date.now() > new Date(attempt.deadline).getTime()
  ) {
    await finalizeAttempt(attempt.id, null);
  }
};

// Automatically finalizes all expired in_progress attempts (called on a timer in server.js).
const finalizeExpiredAttempts = async () => {
  const db = getDb();
  const nowIso = new Date().toISOString();
  const expiredRows = await db.all(
    "SELECT id FROM attempts WHERE status = 'in_progress' AND deadline < ?",
    [nowIso]
  );

  let finalizedCount = 0;
  for (const row of expiredRows) {
    try {
      const outcome = await finalizeAttempt(row.id, null);
      if (outcome.ok) {
        finalizedCount += 1;
      }
    } catch (error) {
      console.error(`Auto-finalize failed for attempt ${row.id}:`, error.message);
    }
  }
  return finalizedCount;
};

const submitAttempt = async (request, response, next) => {
  try {
    const attemptId = request.params.id;
    const outcome = await finalizeAttempt(attemptId, request.user);

    if (!outcome.ok) {
      return sendError(response, outcome.status, outcome.code, outcome.message);
    }

    const db = getDb();
    const attemptRow = await getAttemptRowById(attemptId);
    const resultRow = await db.get(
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
      [outcome.resultId]
    );

    const message =
      outcome.finalStatus === "timed_out"
        ? "Attempt deadline passed. Finalized with saved on-time answers only."
        : "Attempt submitted and auto-graded successfully.";

    return response.status(200).json({
      success: true,
      message,
      data: {
        attempt: formatAttempt(attemptRow),
        result: formatResult(resultRow, true),
      },
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  startAttempt,
  getAllAttempts,
  getAttemptById,
  getAttemptQuestions,
  saveAnswer,
  submitAttempt,
  finalizeExpiredAttempts,
};
