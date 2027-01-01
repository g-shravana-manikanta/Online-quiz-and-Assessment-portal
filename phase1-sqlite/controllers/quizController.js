// Module Owner: Gudivari Reddy Chathurya
// Quizzes CRUD, junction table quiz_questions, publish/unpublish, and immutable version snapshots.

const { getDb, withTransaction } = require("../config/database");
const { sendError, isOwnerOrAdmin } = require("../utils/helpers");
const {
  isNonEmptyString,
  parsePositiveInt,
  parseNumberInRange,
  safeJsonParse,
} = require("../utils/validators");

const VALID_STATUSES = ["draft", "published", "unpublished"];

const formatQuiz = (row) => ({
  id: row.id,
  title: row.title,
  description: row.description,
  subjectId: row.subject_id,
  subject: {
    id: row.subject_id,
    name: row.subject_name,
    code: row.subject_code,
  },
  createdBy: row.created_by,
  creatorName: row.creator_name,
  durationMinutes: row.duration_minutes,
  passingPercentage: row.passing_percentage,
  maxAttempts: row.max_attempts === null || row.max_attempts === undefined ? null : row.max_attempts,
  status: row.status,
  currentVersionId: row.current_version_id,
  currentVersionNumber: row.current_version_number,
  totalMarks: row.total_marks,
  questionCount: row.question_count,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const getQuizWithMeta = async (quizId, includeQuestions = false) => {
  const db = getDb();
  const row = await db.get(
    `SELECT
       qz.*,
       s.name AS subject_name,
       s.code AS subject_code,
       u.name AS creator_name,
       (SELECT COUNT(*) FROM quiz_questions qq WHERE qq.quiz_id = qz.id) AS question_count
     FROM quizzes qz
     INNER JOIN subjects s ON qz.subject_id = s.id
     INNER JOIN users u ON qz.created_by = u.id
     WHERE qz.id = ?`,
    [quizId]
  );

  if (!row) {
    return null;
  }

  const quiz = formatQuiz(row);
  if (includeQuestions) {
    const qRows = await db.all(
      `SELECT
         qq.question_id,
         qq.marks,
         qq.sort_order,
         q.text,
         q.options_json,
         q.correct_option,
         q.difficulty,
         q.tags_json,
         s.id AS subject_id,
         s.name AS subject_name,
         s.code AS subject_code
       FROM quiz_questions qq
       INNER JOIN questions q ON qq.question_id = q.id
       INNER JOIN subjects s ON q.subject_id = s.id
       WHERE qq.quiz_id = ?
       ORDER BY qq.sort_order ASC, qq.question_id ASC`,
      [quizId]
    );

    quiz.questions = qRows.map((q) => ({
      questionId: q.question_id,
      marks: q.marks,
      sortOrder: q.sort_order,
      text: q.text,
      options: safeJsonParse(q.options_json, []),
      correctOption: q.correct_option,
      difficulty: q.difficulty,
      tags: safeJsonParse(q.tags_json, []),
      subject: { id: q.subject_id, name: q.subject_name, code: q.subject_code },
    }));
  }

  return quiz;
};

const validateQuestionSelections = async (rawQuestions, user) => {
  if (!Array.isArray(rawQuestions)) {
    return { status: 400, code: "VALIDATION_ERROR", message: "questions must be an array." };
  }

  const db = getDb();
  const seen = new Set();
  const cleaned = [];

  for (const item of rawQuestions) {
    if (!item || typeof item !== "object") {
      return {
        status: 400,
        code: "VALIDATION_ERROR",
        message: "Each question item must contain questionId and marks.",
      };
    }

    const questionId = parsePositiveInt(item.questionId, null);
    if (questionId === null) {
      return {
        status: 400,
        code: "VALIDATION_ERROR",
        message: "Each questionId must be a positive integer.",
      };
    }
    if (seen.has(questionId)) {
      return {
        status: 400,
        code: "VALIDATION_ERROR",
        message: `Duplicate questionId ${questionId} is not allowed.`,
      };
    }
    seen.add(questionId);

    const marks = parseNumberInRange(item.marks, 0.25, 1000);
    if (marks === null) {
      return {
        status: 400,
        code: "VALIDATION_ERROR",
        message: `marks for question ${questionId} must be between 0.25 and 1000.`,
      };
    }

    const question = await db.get("SELECT id, created_by FROM questions WHERE id = ?", [questionId]);
    if (!question) {
      return {
        status: 404,
        code: "QUESTION_NOT_FOUND",
        message: `Question ${questionId} does not exist.`,
      };
    }
    if (!isOwnerOrAdmin(user, question.created_by)) {
      return {
        status: 403,
        code: "FORBIDDEN",
        message: `You can only add questions you created (questionId: ${questionId}).`,
      };
    }

    cleaned.push({ questionId, marks });
  }

  return { valid: true, questions: cleaned };
};

const getAllQuizzes = async (request, response, next) => {
  try {
    const page = parsePositiveInt(request.query.page, 1);
    const limit = parsePositiveInt(request.query.limit, 10);
    const search = request.query.search ? String(request.query.search).trim() : "";
    const status = request.query.status ? String(request.query.status).trim() : "";
    const subjectId =
      request.query.subjectId !== undefined && request.query.subjectId !== ""
        ? parsePositiveInt(request.query.subjectId, null)
        : null;

    if (page === null || limit === null || limit > 100) {
      return sendError(response, 400, "VALIDATION_ERROR", "page must be >= 1 and limit between 1 and 100.");
    }
    if (request.query.subjectId && subjectId === null) {
      return sendError(response, 400, "VALIDATION_ERROR", "subjectId must be a positive integer.");
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return sendError(response, 400, "VALIDATION_ERROR", "status must be draft, published, or unpublished.");
    }

    const conditions = [];
    const params = [];

    if (request.user.role === "student") {
      conditions.push("qz.status = 'published'");
    } else {
      if (request.user.role === "instructor") {
        conditions.push("qz.created_by = ?");
        params.push(request.user.id);
      }
      if (status) {
        conditions.push("qz.status = ?");
        params.push(status);
      }
    }

    if (subjectId !== null) {
      conditions.push("qz.subject_id = ?");
      params.push(subjectId);
    }
    if (search) {
      const pattern = `%${search.toLowerCase()}%`;
      conditions.push("(LOWER(qz.title) LIKE ? OR LOWER(qz.description) LIKE ?)");
      params.push(pattern, pattern);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const offset = (page - 1) * limit;
    const db = getDb();

    const countRow = await db.get(`SELECT COUNT(*) AS total FROM quizzes qz ${whereSql}`, params);
    const rows = await db.all(
      `SELECT
         qz.*,
         s.name AS subject_name,
         s.code AS subject_code,
         u.name AS creator_name,
         (SELECT COUNT(*) FROM quiz_questions qq WHERE qq.quiz_id = qz.id) AS question_count
       FROM quizzes qz
       INNER JOIN subjects s ON qz.subject_id = s.id
       INNER JOIN users u ON qz.created_by = u.id
       ${whereSql}
       ORDER BY qz.created_at DESC, qz.id DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return response.status(200).json({
      success: true,
      message: "Quizzes fetched successfully.",
      data: rows.map(formatQuiz),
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

const getQuizById = async (request, response, next) => {
  try {
    const isStudent = request.user.role === "student";
    const quiz = await getQuizWithMeta(request.params.id, !isStudent);

    if (!quiz) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (isStudent && quiz.status !== "published") {
      return sendError(response, 403, "FORBIDDEN", "This quiz is not currently published.");
    }
    if (!isStudent && !isOwnerOrAdmin(request.user, quiz.createdBy)) {
      return sendError(response, 403, "FORBIDDEN", "You can only view quizzes you created.");
    }

    return response.status(200).json({
      success: true,
      message: "Quiz fetched successfully.",
      data: quiz,
    });
  } catch (error) {
    return next(error);
  }
};

const parseMaxAttempts = (value) => {
  if (value === undefined || value === null || value === "") {
    return { valid: true, value: null };
  }
  const parsed = Number(value);
  if (!Number.isInteger(parsed) || parsed < 1) {
    return {
      valid: false,
      message: "maxAttempts must be null (unlimited) or a positive integer >= 1.",
    };
  }
  return { valid: true, value: parsed };
};

const createQuiz = async (request, response, next) => {
  try {
    const {
      title,
      description = "",
      subjectId,
      durationMinutes,
      passingPercentage = 40,
      maxAttempts,
      questions = [],
    } = request.body || {};

    if (!isNonEmptyString(title, 3)) {
      return sendError(response, 400, "VALIDATION_ERROR", "Quiz title must be at least 3 characters.");
    }
    if (typeof description !== "string") {
      return sendError(response, 400, "VALIDATION_ERROR", "description must be a string.");
    }

    const parsedSubjectId = parsePositiveInt(subjectId, null);
    if (parsedSubjectId === null) {
      return sendError(response, 400, "VALIDATION_ERROR", "Valid positive integer subjectId is required.");
    }

    const db = getDb();
    const subject = await db.get("SELECT id FROM subjects WHERE id = ?", [parsedSubjectId]);
    if (!subject) {
      return sendError(response, 404, "SUBJECT_NOT_FOUND", "Referenced subject does not exist.");
    }

    const parsedDuration = parseNumberInRange(durationMinutes, 0.02, 300);
    if (parsedDuration === null) {
      return sendError(response, 400, "VALIDATION_ERROR", "durationMinutes must be between 0.02 and 300.");
    }

    const parsedPassing = parseNumberInRange(passingPercentage, 0, 100);
    if (parsedPassing === null) {
      return sendError(response, 400, "VALIDATION_ERROR", "passingPercentage must be between 0 and 100.");
    }

    const maxAttemptsCheck = parseMaxAttempts(maxAttempts);
    if (!maxAttemptsCheck.valid) {
      return sendError(response, 400, "VALIDATION_ERROR", maxAttemptsCheck.message);
    }

    const qCheck = await validateQuestionSelections(questions, request.user);
    if (!qCheck.valid) {
      return sendError(response, qCheck.status, qCheck.code, qCheck.message);
    }

    const now = new Date().toISOString();
    const totalMarks =
      Math.round(qCheck.questions.reduce((sum, item) => sum + item.marks, 0) * 100) / 100;

    const quizId = await withTransaction(async (database) => {
      const insertResult = await database.run(
        `INSERT INTO quizzes (
           title, description, subject_id, created_by, duration_minutes,
           passing_percentage, max_attempts, status, current_version_id, current_version_number,
           total_marks, created_at, updated_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, 'draft', NULL, 0, ?, ?, ?)`,
        [
          title.trim(),
          description.trim(),
          parsedSubjectId,
          request.user.id,
          parsedDuration,
          parsedPassing,
          maxAttemptsCheck.value,
          totalMarks,
          now,
          now,
        ]
      );

      for (let i = 0; i < qCheck.questions.length; i += 1) {
        await database.run(
          `INSERT INTO quiz_questions (quiz_id, question_id, marks, sort_order)
           VALUES (?, ?, ?, ?)`,
          [insertResult.lastID, qCheck.questions[i].questionId, qCheck.questions[i].marks, i + 1]
        );
      }

      return insertResult.lastID;
    });

    const created = await getQuizWithMeta(quizId, true);
    return response.status(201).json({
      success: true,
      message: "Quiz draft created successfully.",
      data: created,
    });
  } catch (error) {
    return next(error);
  }
};

const updateQuiz = async (request, response, next) => {
  try {
    const db = getDb();
    const existing = await db.get("SELECT * FROM quizzes WHERE id = ?", [request.params.id]);
    if (!existing) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, existing.created_by)) {
      return sendError(response, 403, "FORBIDDEN", "You can only update quizzes you created.");
    }
    if (existing.status === "published") {
      return sendError(
        response,
        409,
        "QUIZ_PUBLISHED",
        "Published quizzes cannot be edited directly. Unpublish first."
      );
    }

    const { title, description, subjectId, durationMinutes, passingPercentage, maxAttempts } =
      request.body || {};
    const fields = [];
    const params = [];

    if (title !== undefined) {
      if (!isNonEmptyString(title, 3)) {
        return sendError(response, 400, "VALIDATION_ERROR", "Quiz title must be at least 3 characters.");
      }
      fields.push("title = ?");
      params.push(title.trim());
    }
    if (description !== undefined) {
      if (typeof description !== "string") {
        return sendError(response, 400, "VALIDATION_ERROR", "description must be a string.");
      }
      fields.push("description = ?");
      params.push(description.trim());
    }
    if (subjectId !== undefined) {
      const parsedSubjectId = parsePositiveInt(subjectId, null);
      if (parsedSubjectId === null) {
        return sendError(response, 400, "VALIDATION_ERROR", "subjectId must be a positive integer.");
      }
      const subject = await db.get("SELECT id FROM subjects WHERE id = ?", [parsedSubjectId]);
      if (!subject) {
        return sendError(response, 404, "SUBJECT_NOT_FOUND", "Referenced subject does not exist.");
      }
      fields.push("subject_id = ?");
      params.push(parsedSubjectId);
    }
    if (durationMinutes !== undefined) {
      const parsedDuration = parseNumberInRange(durationMinutes, 0.02, 300);
      if (parsedDuration === null) {
        return sendError(response, 400, "VALIDATION_ERROR", "durationMinutes must be between 0.02 and 300.");
      }
      fields.push("duration_minutes = ?");
      params.push(parsedDuration);
    }
    if (passingPercentage !== undefined) {
      const parsedPassing = parseNumberInRange(passingPercentage, 0, 100);
      if (parsedPassing === null) {
        return sendError(response, 400, "VALIDATION_ERROR", "passingPercentage must be between 0 and 100.");
      }
      fields.push("passing_percentage = ?");
      params.push(parsedPassing);
    }
    if (maxAttempts !== undefined) {
      const maxAttemptsCheck = parseMaxAttempts(maxAttempts);
      if (!maxAttemptsCheck.valid) {
        return sendError(response, 400, "VALIDATION_ERROR", maxAttemptsCheck.message);
      }
      fields.push("max_attempts = ?");
      params.push(maxAttemptsCheck.value);
    }

    if (fields.length > 0) {
      fields.push("updated_at = ?");
      params.push(new Date().toISOString(), request.params.id);
      await db.run(`UPDATE quizzes SET ${fields.join(", ")} WHERE id = ?`, params);
    }

    const updated = await getQuizWithMeta(request.params.id, true);
    return response.status(200).json({
      success: true,
      message: "Quiz updated successfully.",
      data: updated,
    });
  } catch (error) {
    return next(error);
  }
};

const replaceQuizQuestions = async (request, response, next) => {
  try {
    const db = getDb();
    const existing = await db.get("SELECT * FROM quizzes WHERE id = ?", [request.params.id]);
    if (!existing) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, existing.created_by)) {
      return sendError(response, 403, "FORBIDDEN", "You can only update your own quizzes.");
    }
    if (existing.status === "published") {
      return sendError(response, 409, "QUIZ_PUBLISHED", "Unpublish quiz before editing its questions.");
    }

    const qCheck = await validateQuestionSelections((request.body || {}).questions, request.user);
    if (!qCheck.valid) {
      return sendError(response, qCheck.status, qCheck.code, qCheck.message);
    }

    const now = new Date().toISOString();
    const totalMarks =
      Math.round(qCheck.questions.reduce((sum, item) => sum + item.marks, 0) * 100) / 100;

    await withTransaction(async (database) => {
      await database.run("DELETE FROM quiz_questions WHERE quiz_id = ?", [request.params.id]);
      for (let i = 0; i < qCheck.questions.length; i += 1) {
        await database.run(
          `INSERT INTO quiz_questions (quiz_id, question_id, marks, sort_order)
           VALUES (?, ?, ?, ?)`,
          [request.params.id, qCheck.questions[i].questionId, qCheck.questions[i].marks, i + 1]
        );
      }
      await database.run(
        "UPDATE quizzes SET total_marks = ?, updated_at = ? WHERE id = ?",
        [totalMarks, now, request.params.id]
      );
    });

    const updated = await getQuizWithMeta(request.params.id, true);
    return response.status(200).json({
      success: true,
      message: "Quiz questions updated successfully.",
      data: updated,
    });
  } catch (error) {
    return next(error);
  }
};

const publishQuiz = async (request, response, next) => {
  try {
    const quizId = request.params.id;
    const now = new Date().toISOString();

    const outcome = await withTransaction(async (database) => {
      const quiz = await database.get("SELECT * FROM quizzes WHERE id = ?", [quizId]);
      if (!quiz) {
        return { status: 404, code: "QUIZ_NOT_FOUND", message: "Quiz not found." };
      }
      if (!isOwnerOrAdmin(request.user, quiz.created_by)) {
        return { status: 403, code: "FORBIDDEN", message: "You can only publish quizzes you created." };
      }
      if (quiz.status === "published") {
        return { status: 409, code: "ALREADY_PUBLISHED", message: "Quiz is already published." };
      }

      const questions = await database.all(
        `SELECT
           qq.question_id,
           qq.marks,
           qq.sort_order,
           q.text,
           q.options_json,
           q.correct_option,
           q.difficulty,
           s.name AS subject_name,
           s.code AS subject_code
         FROM quiz_questions qq
         INNER JOIN questions q ON qq.question_id = q.id
         INNER JOIN subjects s ON q.subject_id = s.id
         WHERE qq.quiz_id = ?
         ORDER BY qq.sort_order ASC, qq.question_id ASC`,
        [quizId]
      );

      if (questions.length === 0) {
        return {
          status: 400,
          code: "NO_QUESTIONS",
          message: "Add at least one question before publishing.",
        };
      }

      const totalMarks =
        Math.round(questions.reduce((sum, q) => sum + Number(q.marks), 0) * 100) / 100;
      if (totalMarks <= 0) {
        return {
          status: 400,
          code: "INVALID_MARKS",
          message: "Total marks must be greater than 0.",
        };
      }

      const nextVersion = quiz.current_version_number + 1;
      const versionInsert = await database.run(
        `INSERT INTO quiz_versions (
           quiz_id, version_number, title, description, duration_minutes,
           passing_percentage, max_attempts, total_marks, published_by, published_at
         ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [
          quizId,
          nextVersion,
          quiz.title,
          quiz.description,
          quiz.duration_minutes,
          quiz.passing_percentage,
          quiz.max_attempts,
          totalMarks,
          request.user.id,
          now,
        ]
      );

      for (const q of questions) {
        await database.run(
          `INSERT INTO quiz_version_questions (
             quiz_version_id, original_question_id, subject_name, subject_code,
             text, options_json, correct_option, difficulty, marks, sort_order
           ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
          [
            versionInsert.lastID,
            q.question_id,
            q.subject_name,
            q.subject_code,
            q.text,
            q.options_json,
            q.correct_option,
            q.difficulty,
            q.marks,
            q.sort_order,
          ]
        );

        await database.run(
          "UPDATE questions SET usage_count = usage_count + 1, updated_at = ? WHERE id = ?",
          [now, q.question_id]
        );
      }

      await database.run(
        `UPDATE quizzes
         SET status = 'published',
             current_version_id = ?,
             current_version_number = ?,
             total_marks = ?,
             updated_at = ?
         WHERE id = ?`,
        [versionInsert.lastID, nextVersion, totalMarks, now, quizId]
      );

      return { ok: true, versionNumber: nextVersion };
    });

    if (!outcome.ok) {
      return sendError(response, outcome.status, outcome.code, outcome.message);
    }

    const published = await getQuizWithMeta(quizId, true);
    return response.status(200).json({
      success: true,
      message: `Quiz published as version ${outcome.versionNumber}.`,
      data: published,
    });
  } catch (error) {
    return next(error);
  }
};

const unpublishQuiz = async (request, response, next) => {
  try {
    const db = getDb();
    const quiz = await db.get("SELECT * FROM quizzes WHERE id = ?", [request.params.id]);
    if (!quiz) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, quiz.created_by)) {
      return sendError(response, 403, "FORBIDDEN", "You can only unpublish quizzes you created.");
    }
    if (quiz.status !== "published") {
      return sendError(response, 409, "NOT_PUBLISHED", "Only published quizzes can be unpublished.");
    }

    await db.run(
      "UPDATE quizzes SET status = 'unpublished', updated_at = ? WHERE id = ?",
      [new Date().toISOString(), request.params.id]
    );

    const updated = await getQuizWithMeta(request.params.id, true);
    return response.status(200).json({
      success: true,
      message: "Quiz unpublished. Existing snapshots remain intact for attempts.",
      data: updated,
    });
  } catch (error) {
    return next(error);
  }
};

const getQuizVersions = async (request, response, next) => {
  try {
    const db = getDb();
    const quiz = await db.get("SELECT id, created_by FROM quizzes WHERE id = ?", [
      request.params.id,
    ]);
    if (!quiz) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, quiz.created_by)) {
      return sendError(response, 403, "FORBIDDEN", "You can only view versions of your own quizzes.");
    }

    const versionRows = await db.all(
      `SELECT qv.*, u.name AS published_by_name
       FROM quiz_versions qv
       INNER JOIN users u ON qv.published_by = u.id
       WHERE qv.quiz_id = ?
       ORDER BY qv.version_number DESC`,
      [request.params.id]
    );

    const versions = [];
    for (const v of versionRows) {
      const qRows = await db.all(
        `SELECT * FROM quiz_version_questions
         WHERE quiz_version_id = ?
         ORDER BY sort_order ASC, id ASC`,
        [v.id]
      );
      versions.push({
        id: v.id,
        quizId: v.quiz_id,
        versionNumber: v.version_number,
        title: v.title,
        description: v.description,
        durationMinutes: v.duration_minutes,
        passingPercentage: v.passing_percentage,
        maxAttempts: v.max_attempts === null || v.max_attempts === undefined ? null : v.max_attempts,
        totalMarks: v.total_marks,
        publishedBy: v.published_by,
        publishedByName: v.published_by_name,
        publishedAt: v.published_at,
        questions: qRows.map((q) => ({
          id: q.id,
          originalQuestionId: q.original_question_id,
          subjectName: q.subject_name,
          subjectCode: q.subject_code,
          text: q.text,
          options: safeJsonParse(q.options_json, []),
          correctOption: q.correct_option,
          difficulty: q.difficulty,
          marks: q.marks,
          sortOrder: q.sort_order,
        })),
      });
    }

    return response.status(200).json({
      success: true,
      message: "Quiz versions fetched successfully.",
      data: versions,
    });
  } catch (error) {
    return next(error);
  }
};

const deleteQuiz = async (request, response, next) => {
  try {
    const db = getDb();
    const quiz = await db.get("SELECT id, created_by FROM quizzes WHERE id = ?", [
      request.params.id,
    ]);
    if (!quiz) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, quiz.created_by)) {
      return sendError(response, 403, "FORBIDDEN", "You can only delete quizzes you created.");
    }

    const attemptCount = await db.get(
      "SELECT COUNT(*) AS count FROM attempts WHERE quiz_id = ?",
      [request.params.id]
    );
    if (attemptCount.count > 0) {
      return sendError(
        response,
        409,
        "QUIZ_HAS_ATTEMPTS",
        "Cannot delete a quiz that already has student attempts."
      );
    }

    await db.run("DELETE FROM quizzes WHERE id = ?", [request.params.id]);
    return response.status(204).send();
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getAllQuizzes,
  getQuizById,
  createQuiz,
  updateQuiz,
  replaceQuizQuestions,
  publishQuiz,
  unpublishQuiz,
  getQuizVersions,
  deleteQuiz,
};
