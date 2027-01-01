// Module Owner: Diviti Bharadwaj
// Module 9 style: filtering, logical difficulty sorting (difficultyRank), skip/limit pagination,
// populate("subjectId"), and streamed CSV import pipeline.

const { Writable } = require("stream");
const { pipeline } = require("stream/promises");
const Question = require("../models/Question");
const Subject = require("../models/Subject");
const Quiz = require("../models/Quiz");
const { createCsvParserStream } = require("../utils/csvStreams");
const { sendError, isOwnerOrAdmin } = require("../utils/helpers");
const {
  VALID_DIFFICULTIES,
  DIFFICULTY_RANK,
  isNonEmptyString,
  isValidObjectId,
  escapeRegex,
  parsePositiveInt,
  cleanOptions,
  cleanTags,
} = require("../utils/validators");

const SORT_ALLOWLIST = {
  difficulty: "difficultyRank",
  usageCount: "usageCount",
  createdAt: "createdAt",
};

const REQUIRED_CSV_HEADERS = ["text", "subjectCode", "difficulty", "options", "correctOption"];

const formatQuestion = (doc) => {
  const subjectPop = doc.subjectId && typeof doc.subjectId === "object" && doc.subjectId.name;
  const creatorPop = doc.createdBy && typeof doc.createdBy === "object" && doc.createdBy.name;

  return {
    id: String(doc._id),
    subjectId: subjectPop ? String(doc.subjectId._id) : String(doc.subjectId),
    subject: subjectPop
      ? { id: String(doc.subjectId._id), name: doc.subjectId.name, code: doc.subjectId.code }
      : undefined,
    createdBy: creatorPop ? String(doc.createdBy._id) : String(doc.createdBy),
    creatorName: creatorPop ? doc.createdBy.name : undefined,
    text: doc.text,
    options: doc.options,
    correctOption: doc.correctOption,
    difficulty: doc.difficulty,
    tags: doc.tags,
    usageCount: doc.usageCount,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt,
  };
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

    // 1. Build Filter Object (Module 9 style)
    const filter = {};
    if (request.user.role !== "admin") {
      filter.createdBy = request.user.id;
    }
    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ text: regex }, { tags: regex }, { options: regex }];
    }
    if (subject) {
      if (isValidObjectId(subject)) {
        filter.subjectId = subject;
      } else {
        const regex = new RegExp(`^${escapeRegex(subject)}$`, "i");
        const matchedSubject = await Subject.findOne({ $or: [{ code: regex }, { name: regex }] });
        if (!matchedSubject) {
          return response.status(200).json({
            success: true,
            message: "Questions fetched successfully.",
            data: [],
            meta: { page, limit, total: 0, totalPages: 1, sortBy, order },
          });
        }
        filter.subjectId = matchedSubject._id;
      }
    }
    if (difficulty) {
      filter.difficulty = difficulty;
    }
    if (tag) {
      filter.tags = tag;
    }

    // 2. Build Sort Object
    const sortObj = {};
    sortObj[SORT_ALLOWLIST[sortBy]] = order === "asc" ? 1 : -1;
    sortObj._id = 1;

    // 3. Pagination
    const skip = (page - 1) * limit;
    const total = await Question.countDocuments(filter);
    const docs = await Question.find(filter)
      .populate("subjectId", "name code")
      .populate("createdBy", "name")
      .sort(sortObj)
      .skip(skip)
      .limit(limit);

    return response.status(200).json({
      success: true,
      message: "Questions fetched successfully.",
      data: docs.map(formatQuestion),
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit) || 1,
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
    const doc = await Question.findById(request.params.id)
      .populate("subjectId", "name code")
      .populate("createdBy", "name");

    if (!doc) {
      return sendError(response, 404, "QUESTION_NOT_FOUND", "Question not found.");
    }
    if (!isOwnerOrAdmin(request.user, doc.createdBy._id)) {
      return sendError(response, 403, "FORBIDDEN", "You can only view questions you created.");
    }

    return response.status(200).json({
      success: true,
      message: "Question fetched successfully.",
      data: formatQuestion(doc),
    });
  } catch (error) {
    return next(error);
  }
};

const createQuestion = async (request, response, next) => {
  try {
    const { subjectId, text, options, correctOption, difficulty, tags } = request.body || {};

    if (!isValidObjectId(subjectId)) {
      return sendError(response, 400, "VALIDATION_ERROR", "Valid MongoDB ObjectId subjectId is required.");
    }
    const subject = await Subject.findById(subjectId);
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

    const saved = await new Question({
      subjectId,
      createdBy: request.user.id,
      text: text.trim(),
      options: optionsCheck.value,
      correctOption: correctOption.trim(),
      difficulty: normalizedDifficulty,
      difficultyRank: DIFFICULTY_RANK[normalizedDifficulty],
      tags: tagsCheck.value,
      usageCount: 0,
    }).save();

    const populated = await Question.findById(saved._id)
      .populate("subjectId", "name code")
      .populate("createdBy", "name");

    return response.status(201).json({
      success: true,
      message: "Question created successfully.",
      data: formatQuestion(populated),
    });
  } catch (error) {
    return next(error);
  }
};

const updateQuestion = async (request, response, next) => {
  try {
    const existing = await Question.findById(request.params.id);
    if (!existing) {
      return sendError(response, 404, "QUESTION_NOT_FOUND", "Question not found.");
    }
    if (!isOwnerOrAdmin(request.user, existing.createdBy)) {
      return sendError(response, 403, "FORBIDDEN", "You can only update questions you created.");
    }

    const { subjectId, text, options, correctOption, difficulty, tags } = request.body || {};
    const updates = {};

    if (subjectId !== undefined) {
      if (!isValidObjectId(subjectId)) {
        return sendError(response, 400, "VALIDATION_ERROR", "subjectId must be a valid ObjectId.");
      }
      const subject = await Subject.findById(subjectId);
      if (!subject) {
        return sendError(response, 404, "SUBJECT_NOT_FOUND", "Referenced subject does not exist.");
      }
      updates.subjectId = subjectId;
    }

    if (text !== undefined) {
      if (!isNonEmptyString(text, 3)) {
        return sendError(response, 400, "VALIDATION_ERROR", "Question text must be at least 3 characters.");
      }
      updates.text = text.trim();
    }

    let finalOptions = existing.options;
    if (options !== undefined) {
      const optionsCheck = cleanOptions(options);
      if (!optionsCheck.valid) {
        return sendError(response, 400, "VALIDATION_ERROR", optionsCheck.message);
      }
      finalOptions = optionsCheck.value;
      updates.options = finalOptions;
    }

    const finalCorrect =
      correctOption !== undefined
        ? typeof correctOption === "string"
          ? correctOption.trim()
          : ""
        : existing.correctOption;

    if (!finalCorrect || !finalOptions.includes(finalCorrect)) {
      return sendError(
        response,
        400,
        "VALIDATION_ERROR",
        "correctOption must match one of the question options exactly."
      );
    }
    if (correctOption !== undefined) {
      updates.correctOption = finalCorrect;
    }

    if (difficulty !== undefined) {
      const normalized = typeof difficulty === "string" ? difficulty.toLowerCase() : "";
      if (!VALID_DIFFICULTIES.includes(normalized)) {
        return sendError(response, 400, "VALIDATION_ERROR", "difficulty must be easy, medium, or hard.");
      }
      updates.difficulty = normalized;
      updates.difficultyRank = DIFFICULTY_RANK[normalized];
    }

    if (tags !== undefined) {
      const tagsCheck = cleanTags(tags);
      if (!tagsCheck.valid) {
        return sendError(response, 400, "VALIDATION_ERROR", tagsCheck.message);
      }
      updates.tags = tagsCheck.value;
    }

    const updated = await Question.findByIdAndUpdate(
      request.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    )
      .populate("subjectId", "name code")
      .populate("createdBy", "name");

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
    const existing = await Question.findById(request.params.id);
    if (!existing) {
      return sendError(response, 404, "QUESTION_NOT_FOUND", "Question not found.");
    }
    if (!isOwnerOrAdmin(request.user, existing.createdBy)) {
      return sendError(response, 403, "FORBIDDEN", "You can only delete questions you created.");
    }

    const usedInQuizzes = await Quiz.countDocuments({ "questions.questionId": request.params.id });
    if (usedInQuizzes > 0) {
      return sendError(
        response,
        409,
        "FOREIGN_KEY_CONFLICT",
        "Cannot delete a question currently used in a quiz."
      );
    }

    await Question.findByIdAndDelete(request.params.id);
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
            subject = await Subject.findOne({ code: codeKey });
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

          await new Question({
            subjectId: subject._id,
            createdBy: request.user.id,
            text: text.trim(),
            options: optionsCheck.value,
            correctOption: trimmedCorrect,
            difficulty: normalizedDifficulty,
            difficultyRank: DIFFICULTY_RANK[normalizedDifficulty],
            tags: tagsCheck.value,
            usageCount: 0,
          }).save();

          report.importedCount += 1;
          return callback();
        } catch (error) {
          return callback(error);
        }
      },
    });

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
