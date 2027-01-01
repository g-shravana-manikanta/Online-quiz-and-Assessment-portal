// Module Owner: Diviti Bharadwaj
// Questions CRUD with JOIN subjects, search/filter/logical difficulty sort/pagination,
// and streamed CSV import using Readable -> Transform -> Writable + pipeline().

const { Writable } = require("stream");
const { pipeline } = require("stream/promises");
const { getDb } = require("../config/database");
const { createCsvParserStream } = require("../utils/csvStreams");
const { sendError, isOwnerOrAdmin } = require("../utils/helpers");
const {
  VALID_DIFFICULTIES,
  isNonEmptyString,
  parsePositiveInt,
  cleanOptions,
  cleanTags,
  safeJsonParse,
} = require("../utils/validators");

const SORT_ALLOWLIST = {
  difficulty:
    "CASE q.difficulty WHEN 'easy' THEN 1 WHEN 'medium' THEN 2 WHEN 'hard' THEN 3 ELSE 4 END",
  usageCount: "q.usage_count",
  createdAt: "q.created_at",
};

const REQUIRED_CSV_HEADERS = ["text", "subjectCode", "difficulty", "options", "correctOption"];

const formatQuestion = (row) => ({
  id: row.id,
  subjectId: row.subject_id,
  subject: {
    id: row.subject_id,
    name: row.subject_name,
    code: row.subject_code,
  },
  createdBy: row.created_by,
  creatorName: row.creator_name,
  text: row.text,
  options: safeJsonParse(row.options_json, []),
  correctOption: row.correct_option,
  difficulty: row.difficulty,
  tags: safeJsonParse(row.tags_json, []),
  usageCount: row.usage_count,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const getQuestionRowById = async (questionId) => {
  const db = getDb();
  return db.get(
    `SELECT
       q.*,
       s.name AS subject_name,
       s.code AS subject_code,
       u.name AS creator_name
     FROM questions q
     INNER JOIN subjects s ON q.subject_id = s.id
     INNER JOIN users u ON q.created_by = u.id
     WHERE q.id = ?`,
    [questionId]
  );
};

const getAllQuestions = async (request, response, next) => {
  try {
    const search = request.query.search ? String(request.query.search).trim() : "";
    const subject = request.query.subject ? String(request.query.subject).trim() : "";
    const difficulty = request.query.difficulty
      ? String(request.query.difficulty).trim().toLowerCase()
      : "";
    const tag = request.query.tag ? String(request.query.tag).trim().toLowerCase() : "";
    const sortBy = request.query.sortBy ? String(request.query.sortBy).trim() : "createdAt";
    const order = String(request.query.order || request.query.sortDir || "desc")
      .trim()
      .toLowerCase();

    const page = parsePositiveInt(request.query.page, 1);
    const limit = parsePositiveInt(request.query.limit, 10);

    if (page === null || limit === null || limit > 100) {
      return sendError(response, 400, "VALIDATION_ERROR", "page must be >= 1 and limit between 1 and 100.");
    }
    if (difficulty && !VALID_DIFFICULTIES.includes(difficulty)) {
      return sendError(response, 400, "VALIDATION_ERROR", "difficulty must be easy, medium, or hard.");
    }
    if (!SORT_ALLOWLIST[sortBy]) {
      return sendError(
        response,
        400,
        "VALIDATION_ERROR",
        `sortBy must be one of: ${Object.keys(SORT_ALLOWLIST).join(", ")}.`
      );
    }
    if (!["asc", "desc"].includes(order)) {
      return sendError(response, 400, "VALIDATION_ERROR", "order must be 'asc' or 'desc'.");
    }

    const conditions = [];
    const params = [];

    // Instructors only see their own questions; admins see all.
    if (request.user.role !== "admin") {
      conditions.push("q.created_by = ?");
      params.push(request.user.id);
    }

    if (search) {
      const pattern = `%${search.toLowerCase()}%`;
      conditions.push(
        "(LOWER(q.text) LIKE ? OR LOWER(q.tags_json) LIKE ? OR LOWER(q.options_json) LIKE ?)"
      );
      params.push(pattern, pattern, pattern);
    }

    if (subject) {
      const subjectId = parsePositiveInt(subject, null);
      if (subjectId !== null) {
        conditions.push("q.subject_id = ?");
        params.push(subjectId);
      } else {
        conditions.push("(LOWER(s.code) = ? OR LOWER(s.name) = ?)");
        params.push(subject.toLowerCase(), subject.toLowerCase());
      }
    }

    if (difficulty) {
      conditions.push("q.difficulty = ?");
      params.push(difficulty);
    }

    if (tag) {
      conditions.push("LOWER(q.tags_json) LIKE ?");
      params.push(`%"${tag}"%`);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const orderSql = order === "asc" ? "ASC" : "DESC";
    const offset = (page - 1) * limit;
    const db = getDb();

    const countRow = await db.get(
      `SELECT COUNT(*) AS total
       FROM questions q
       INNER JOIN subjects s ON q.subject_id = s.id
       ${whereSql}`,
      params
    );

    const rows = await db.all(
      `SELECT
         q.*,
         s.name AS subject_name,
         s.code AS subject_code,
         u.name AS creator_name
       FROM questions q
       INNER JOIN subjects s ON q.subject_id = s.id
       INNER JOIN users u ON q.created_by = u.id
       ${whereSql}
       ORDER BY ${SORT_ALLOWLIST[sortBy]} ${orderSql}, q.id ASC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return response.status(200).json({
      success: true,
      message: "Questions fetched successfully.",
      data: rows.map(formatQuestion),
      meta: {
        page,
        limit,
        total: countRow.total,
        totalPages: Math.ceil(countRow.total / limit) || 1,
        sortBy,
        order,
      },
    });
  } catch (error) {
    return next(error);
  }
};

const getQuestionById = async (request, response, next) => {
  try {
    const row = await getQuestionRowById(request.params.id);
    if (!row) {
      return sendError(response, 404, "QUESTION_NOT_FOUND", "Question not found.");
    }
    if (!isOwnerOrAdmin(request.user, row.created_by)) {
      return sendError(response, 403, "FORBIDDEN", "You can only view questions you created.");
    }

    return response.status(200).json({
      success: true,
      message: "Question fetched successfully.",
      data: formatQuestion(row),
    });
  } catch (error) {
    return next(error);
  }
};

const createQuestion = async (request, response, next) => {
  try {
    const { subjectId, text, options, correctOption, difficulty, tags } = request.body || {};

    const parsedSubjectId = parsePositiveInt(subjectId, null);
    if (parsedSubjectId === null) {
      return sendError(response, 400, "VALIDATION_ERROR", "Valid positive integer subjectId is required.");
    }

    const db = getDb();
    const subject = await db.get("SELECT id FROM subjects WHERE id = ?", [parsedSubjectId]);
    if (!subject) {
      return sendError(response, 404, "SUBJECT_NOT_FOUND", "Referenced subject does not exist.");
    }

    if (!isNonEmptyString(text, 3)) {
      return sendError(response, 400, "VALIDATION_ERROR", "Question text must be at least 3 characters.");
    }

    const optionsCheck = cleanOptions(options);
    if (!optionsCheck.valid) {
      return sendError(response, 400, "VALIDATION_ERROR", optionsCheck.message);
    }

    if (!isNonEmptyString(correctOption, 1) || !optionsCheck.value.includes(correctOption.trim())) {
      return sendError(
        response,
        400,
        "VALIDATION_ERROR",
        "correctOption must match one of the provided options exactly."
      );
    }

    const normalizedDifficulty = typeof difficulty === "string" ? difficulty.toLowerCase() : "";
    if (!VALID_DIFFICULTIES.includes(normalizedDifficulty)) {
      return sendError(response, 400, "VALIDATION_ERROR", "difficulty must be easy, medium, or hard.");
    }

    const tagsCheck = cleanTags(tags);
    if (!tagsCheck.valid) {
      return sendError(response, 400, "VALIDATION_ERROR", tagsCheck.message);
    }

    const now = new Date().toISOString();
    const insertResult = await db.run(
      `INSERT INTO questions (
         subject_id, created_by, text, options_json, correct_option,
         difficulty, tags_json, usage_count, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
      [
        parsedSubjectId,
        request.user.id,
        text.trim(),
        JSON.stringify(optionsCheck.value),
        correctOption.trim(),
        normalizedDifficulty,
        JSON.stringify(tagsCheck.value),
        now,
        now,
      ]
    );

    const createdRow = await getQuestionRowById(insertResult.lastID);
    return response.status(201).json({
      success: true,
      message: "Question created successfully.",
      data: formatQuestion(createdRow),
    });
  } catch (error) {
    return next(error);
  }
};

const updateQuestion = async (request, response, next) => {
  try {
    const db = getDb();
    const existing = await getQuestionRowById(request.params.id);
    if (!existing) {
      return sendError(response, 404, "QUESTION_NOT_FOUND", "Question not found.");
    }
    if (!isOwnerOrAdmin(request.user, existing.created_by)) {
      return sendError(response, 403, "FORBIDDEN", "You can only update questions you created.");
    }

    const { subjectId, text, options, correctOption, difficulty, tags } = request.body || {};
    const fields = [];
    const params = [];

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

    if (text !== undefined) {
      if (!isNonEmptyString(text, 3)) {
        return sendError(response, 400, "VALIDATION_ERROR", "Question text must be at least 3 characters.");
      }
      fields.push("text = ?");
      params.push(text.trim());
    }

    let finalOptions = safeJsonParse(existing.options_json, []);
    if (options !== undefined) {
      const optionsCheck = cleanOptions(options);
      if (!optionsCheck.valid) {
        return sendError(response, 400, "VALIDATION_ERROR", optionsCheck.message);
      }
      finalOptions = optionsCheck.value;
      fields.push("options_json = ?");
      params.push(JSON.stringify(finalOptions));
    }

    const finalCorrect =
      correctOption !== undefined
        ? typeof correctOption === "string"
          ? correctOption.trim()
          : ""
        : existing.correct_option;

    if (!finalCorrect || !finalOptions.includes(finalCorrect)) {
      return sendError(
        response,
        400,
        "VALIDATION_ERROR",
        "correctOption must match one of the question options exactly."
      );
    }
    if (correctOption !== undefined) {
      fields.push("correct_option = ?");
      params.push(finalCorrect);
    }

    if (difficulty !== undefined) {
      const normalizedDifficulty = typeof difficulty === "string" ? difficulty.toLowerCase() : "";
      if (!VALID_DIFFICULTIES.includes(normalizedDifficulty)) {
        return sendError(response, 400, "VALIDATION_ERROR", "difficulty must be easy, medium, or hard.");
      }
      fields.push("difficulty = ?");
      params.push(normalizedDifficulty);
    }

    if (tags !== undefined) {
      const tagsCheck = cleanTags(tags);
      if (!tagsCheck.valid) {
        return sendError(response, 400, "VALIDATION_ERROR", tagsCheck.message);
      }
      fields.push("tags_json = ?");
      params.push(JSON.stringify(tagsCheck.value));
    }

    if (fields.length > 0) {
      fields.push("updated_at = ?");
      params.push(new Date().toISOString(), request.params.id);
      await db.run(`UPDATE questions SET ${fields.join(", ")} WHERE id = ?`, params);
    }

    const updated = await getQuestionRowById(request.params.id);
    return response.status(200).json({
      success: true,
      message: "Question updated successfully.",
      data: formatQuestion(updated),
    });
  } catch (error) {
    return next(error);
  }
};

const deleteQuestion = async (request, response, next) => {
  try {
    const db = getDb();
    const existing = await getQuestionRowById(request.params.id);
    if (!existing) {
      return sendError(response, 404, "QUESTION_NOT_FOUND", "Question not found.");
    }
    if (!isOwnerOrAdmin(request.user, existing.created_by)) {
      return sendError(response, 403, "FORBIDDEN", "You can only delete questions you created.");
    }

    await db.run("DELETE FROM questions WHERE id = ?", [request.params.id]);
    return response.status(204).send();
  } catch (error) {
    return next(error);
  }
};

const importQuestionsCsv = async (request, response, next) => {
  try {
    const contentType = String(request.headers["content-type"] || "").toLowerCase();
    if (!contentType.includes("text/csv") && !contentType.includes("text/plain")) {
      return sendError(
        response,
        400,
        "UNSUPPORTED_CONTENT_TYPE",
        "Send raw CSV data with header 'Content-Type: text/csv'."
      );
    }

    const db = getDb();
    const subjectCache = new Map();
    const report = { totalRows: 0, importedCount: 0, rejectedCount: 0, errors: [] };
    const parserStream = createCsvParserStream();
    let headerVerified = false;

    const importerWritable = new Writable({
      objectMode: true,
      async write(row, encoding, callback) {
        try {
          if (!headerVerified) {
            const missingHeaders = REQUIRED_CSV_HEADERS.filter(
              (col) => !row.headers.includes(col)
            );
            if (missingHeaders.length > 0) {
              const err = new Error(
                `Missing required CSV headers: ${missingHeaders.join(", ")}.`
              );
              err.statusCode = 400;
              err.errorCode = "INVALID_CSV_HEADERS";
              return callback(err);
            }
            headerVerified = true;
          }

          report.totalRows += 1;

          if (row.parseError) {
            report.rejectedCount += 1;
            report.errors.push({ rowNumber: row.rowNumber, reason: row.parseError });
            return callback();
          }
          if (row.extraColumns > 0) {
            report.rejectedCount += 1;
            report.errors.push({
              rowNumber: row.rowNumber,
              reason: "Row has more columns than the CSV header.",
            });
            return callback();
          }

          const { text, subjectCode, difficulty, options, correctOption, tags } = row.data;

          if (!isNonEmptyString(text, 3)) {
            report.rejectedCount += 1;
            report.errors.push({ rowNumber: row.rowNumber, reason: "text must be at least 3 characters." });
            return callback();
          }
          if (!isNonEmptyString(subjectCode, 2)) {
            report.rejectedCount += 1;
            report.errors.push({ rowNumber: row.rowNumber, reason: "subjectCode is required." });
            return callback();
          }

          const codeKey = subjectCode.trim().toUpperCase();
          let subject = subjectCache.get(codeKey);
          if (subject === undefined) {
            subject = await db.get("SELECT id FROM subjects WHERE code = ? COLLATE NOCASE", [codeKey]);
            subjectCache.set(codeKey, subject || null);
          }
          if (!subject) {
            report.rejectedCount += 1;
            report.errors.push({
              rowNumber: row.rowNumber,
              reason: `Subject with code '${subjectCode}' was not found.`,
            });
            return callback();
          }

          const normalizedDifficulty = String(difficulty || "").toLowerCase();
          if (!VALID_DIFFICULTIES.includes(normalizedDifficulty)) {
            report.rejectedCount += 1;
            report.errors.push({
              rowNumber: row.rowNumber,
              reason: "difficulty must be easy, medium, or hard.",
            });
            return callback();
          }

          const rawOptions = options ? options.split("|").map((item) => item.trim()) : [];
          const optionsCheck = cleanOptions(rawOptions);
          if (!optionsCheck.valid) {
            report.rejectedCount += 1;
            report.errors.push({ rowNumber: row.rowNumber, reason: optionsCheck.message });
            return callback();
          }

          const trimmedCorrect = String(correctOption || "").trim();
          if (!optionsCheck.value.includes(trimmedCorrect)) {
            report.rejectedCount += 1;
            report.errors.push({
              rowNumber: row.rowNumber,
              reason: "correctOption does not match any provided option.",
            });
            return callback();
          }

          const tagsCheck = cleanTags(tags || "");
          if (!tagsCheck.valid) {
            report.rejectedCount += 1;
            report.errors.push({ rowNumber: row.rowNumber, reason: tagsCheck.message });
            return callback();
          }

          const now = new Date().toISOString();
          await db.run(
            `INSERT INTO questions (
               subject_id, created_by, text, options_json, correct_option,
               difficulty, tags_json, usage_count, created_at, updated_at
             ) VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
            [
              subject.id,
              request.user.id,
              text.trim(),
              JSON.stringify(optionsCheck.value),
              trimmedCorrect,
              normalizedDifficulty,
              JSON.stringify(tagsCheck.value),
              now,
              now,
            ]
          );

          report.importedCount += 1;
          return callback();
        } catch (error) {
          return callback(error);
        }
      },
    });

    // Pipeline ensures error propagation and stream cleanup (Module 7)
    await pipeline(request, parserStream, importerWritable);

    if (!parserStream.csvHeaders || parserStream.csvHeaders.length === 0) {
      return sendError(response, 400, "EMPTY_CSV", "CSV body is empty or missing headers.");
    }

    if (!headerVerified) {
      const missingHeaders = REQUIRED_CSV_HEADERS.filter(
        (col) => !parserStream.csvHeaders.includes(col)
      );
      if (missingHeaders.length > 0) {
        return sendError(
          response,
          400,
          "INVALID_CSV_HEADERS",
          `Missing required CSV headers: ${missingHeaders.join(", ")}.`
        );
      }
    }

    const statusCode = report.importedCount > 0 ? 201 : 200;
    return response.status(statusCode).json({
      success: true,
      message: `CSV import completed: ${report.importedCount} imported, ${report.rejectedCount} rejected.`,
      data: report,
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getAllQuestions,
  getQuestionById,
  createQuestion,
  updateQuestion,
  deleteQuestion,
  importQuestionsCsv,
};
