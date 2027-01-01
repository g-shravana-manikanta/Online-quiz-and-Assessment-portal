// Module Owner: Gudivari Reddy Chathurya
// Direct Mongoose CRUD, publish/unpublish, and immutable QuizVersion snapshots.

const Quiz = require("../models/Quiz");
const QuizVersion = require("../models/QuizVersion");
const Question = require("../models/Question");
const Subject = require("../models/Subject");
const Attempt = require("../models/Attempt");
const { sendError, isOwnerOrAdmin } = require("../utils/helpers");
const {
  isNonEmptyString,
  isValidObjectId,
  escapeRegex,
  parsePositiveInt,
  parseNumberInRange,
} = require("../utils/validators");

const VALID_STATUSES = ["draft", "published", "unpublished"];

const formatQuiz = (doc, includeQuestions = false) => {
  const subjectPop = doc.subjectId && typeof doc.subjectId === "object" && doc.subjectId.name;
  const creatorPop = doc.createdBy && typeof doc.createdBy === "object" && doc.createdBy.name;

  const quiz = {
    id: String(doc._id),
    title: doc.title,
    description: doc.description,
    subjectId: subjectPop ? String(doc.subjectId._id) : String(doc.subjectId),
    subject: subjectPop
      ? { id: String(doc.subjectId._id), name: doc.subjectId.name, code: doc.subjectId.code }
      : undefined,
    createdBy: creatorPop ? String(doc.createdBy._id) : String(doc.createdBy),
    creatorName: creatorPop ? doc.createdBy.name : undefined,
    durationMinutes: doc.durationMinutes,
    passingPercentage: doc.passingPercentage,
    maxAttempts: doc.maxAttempts === null || doc.maxAttempts === undefined ? null : doc.maxAttempts,
    status: doc.status,
    currentVersionId: doc.currentVersionId ? String(doc.currentVersionId) : null,
    currentVersionNumber: doc.currentVersionNumber,
    totalMarks: doc.totalMarks,
    questionCount: Array.isArray(doc.questions) ? doc.questions.length : 0,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt,
  };

  if (includeQuestions) {
    quiz.questions = doc.questions
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder)
      .map((item) => {
        const q = item.questionId && typeof item.questionId === "object" && item.questionId.text
          ? item.questionId
          : null;
        return {
          questionId: q ? String(q._id) : String(item.questionId),
          marks: item.marks,
          sortOrder: item.sortOrder,
          text: q ? q.text : undefined,
          options: q ? q.options : undefined,
          correctOption: q ? q.correctOption : undefined,
          difficulty: q ? q.difficulty : undefined,
          tags: q ? q.tags : undefined,
          subject:
            q && q.subjectId && typeof q.subjectId === "object" && q.subjectId.name
              ? { id: String(q.subjectId._id), name: q.subjectId.name, code: q.subjectId.code }
              : undefined,
        };
      });
  }

  return quiz;
};

const loadPopulatedQuiz = async (quizId, includeQuestions = false) => {
  let query = Quiz.findById(quizId)
    .populate("subjectId", "name code")
    .populate("createdBy", "name");
  if (includeQuestions) {
    query = query.populate({
      path: "questions.questionId",
      populate: { path: "subjectId", select: "name code" },
    });
  }
  return query;
};

const validateQuestionSelections = async (rawQuestions, user) => {
  if (!Array.isArray(rawQuestions)) {
    return { status: 400, code: "VALIDATION_ERROR", message: "questions must be an array." };
  }

  const seen = new Set();
  const cleaned = [];

  for (let i = 0; i < rawQuestions.length; i += 1) {
    const item = rawQuestions[i];
    if (!item || !isValidObjectId(item.questionId)) {
      return {
        status: 400,
        code: "VALIDATION_ERROR",
        message: "Each question item must include a valid MongoDB ObjectId questionId.",
      };
    }

    const qId = String(item.questionId);
    if (seen.has(qId)) {
      return {
        status: 400,
        code: "VALIDATION_ERROR",
        message: `Duplicate questionId ${qId} is not allowed.`,
      };
    }
    seen.add(qId);

    const marks = parseNumberInRange(item.marks, 0.25, 1000);
    if (marks === null) {
      return {
        status: 400,
        code: "VALIDATION_ERROR",
        message: `marks for question ${qId} must be between 0.25 and 1000.`,
      };
    }

    const question = await Question.findById(qId);
    if (!question) {
      return { status: 404, code: "QUESTION_NOT_FOUND", message: `Question ${qId} not found.` };
    }
    if (!isOwnerOrAdmin(user, question.createdBy)) {
      return {
        status: 403,
        code: "FORBIDDEN",
        message: `You can only add questions you created (questionId: ${qId}).`,
      };
    }

    cleaned.push({ questionId: qId, marks, sortOrder: i + 1 });
  }

  return { valid: true, questions: cleaned };
};

const getAllQuizzes = async (request, response, next) => {
  try {
    const page = parsePositiveInt(request.query.page, 1);
    const limit = parsePositiveInt(request.query.limit, 10);
    const search = request.query.search ? String(request.query.search).trim() : "";
    const status = request.query.status ? String(request.query.status).trim() : "";
    const subjectId = request.query.subjectId ? String(request.query.subjectId).trim() : "";

    if (page === null || limit === null || limit > 100) {
      return sendError(response, 400, "VALIDATION_ERROR", "page must be >= 1 and limit between 1 and 100.");
    }
    if (subjectId && !isValidObjectId(subjectId)) {
      return sendError(response, 400, "VALIDATION_ERROR", "subjectId must be a valid ObjectId.");
    }
    if (status && !VALID_STATUSES.includes(status)) {
      return sendError(response, 400, "VALIDATION_ERROR", "status must be draft, published, or unpublished.");
    }

    const filter = {};
    if (request.user.role === "student") {
      filter.status = "published";
    } else {
      if (request.user.role === "instructor") {
        filter.createdBy = request.user.id;
      }
      if (status) {
        filter.status = status;
      }
    }
    if (subjectId) {
      filter.subjectId = subjectId;
    }
    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ title: regex }, { description: regex }];
    }

    const skip = (page - 1) * limit;
    const total = await Quiz.countDocuments(filter);
    const docs = await Quiz.find(filter)
      .populate("subjectId", "name code")
      .populate("createdBy", "name")
      .sort({ createdAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit);

    return response.status(200).json({
      success: true,
      message: "Quizzes fetched successfully.",
      data: docs.map((doc) => formatQuiz(doc, false)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    });
  } catch (error) {
    return next(error);
  }
};

const getQuizById = async (request, response, next) => {
  try {
    const isStudent = request.user.role === "student";
    const doc = await loadPopulatedQuiz(request.params.id, !isStudent);

    if (!doc) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (isStudent && doc.status !== "published") {
      return sendError(response, 403, "FORBIDDEN", "This quiz is not currently published.");
    }
    if (!isStudent && !isOwnerOrAdmin(request.user, doc.createdBy._id)) {
      return sendError(response, 403, "FORBIDDEN", "You can only view quizzes you created.");
    }

    return response.status(200).json({
      success: true,
      message: "Quiz fetched successfully.",
      data: formatQuiz(doc, !isStudent),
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
    if (!isValidObjectId(subjectId)) {
      return sendError(response, 400, "VALIDATION_ERROR", "Valid MongoDB ObjectId subjectId is required.");
    }
    const subject = await Subject.findById(subjectId);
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

    const totalMarks =
      Math.round(qCheck.questions.reduce((sum, item) => sum + item.marks, 0) * 100) / 100;

    const saved = await new Quiz({
      title: title.trim(),
      description: description.trim(),
      subjectId,
      createdBy: request.user.id,
      durationMinutes: parsedDuration,
      passingPercentage: parsedPassing,
      maxAttempts: maxAttemptsCheck.value,
      status: "draft",
      currentVersionId: null,
      currentVersionNumber: 0,
      totalMarks,
      questions: qCheck.questions,
    }).save();

    const populated = await loadPopulatedQuiz(saved._id, true);
    return response.status(201).json({
      success: true,
      message: "Quiz draft created successfully.",
      data: formatQuiz(populated, true),
    });
  } catch (error) {
    return next(error);
  }
};

const updateQuiz = async (request, response, next) => {
  try {
    const existing = await Quiz.findById(request.params.id);
    if (!existing) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, existing.createdBy)) {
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
    const updates = {};

    if (title !== undefined) {
      if (!isNonEmptyString(title, 3)) {
        return sendError(response, 400, "VALIDATION_ERROR", "Quiz title must be at least 3 characters.");
      }
      updates.title = title.trim();
    }
    if (description !== undefined) {
      if (typeof description !== "string") {
        return sendError(response, 400, "VALIDATION_ERROR", "description must be a string.");
      }
      updates.description = description.trim();
    }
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
    if (durationMinutes !== undefined) {
      const parsedDuration = parseNumberInRange(durationMinutes, 0.02, 300);
      if (parsedDuration === null) {
        return sendError(response, 400, "VALIDATION_ERROR", "durationMinutes must be between 0.02 and 300.");
      }
      updates.durationMinutes = parsedDuration;
    }
    if (passingPercentage !== undefined) {
      const parsedPassing = parseNumberInRange(passingPercentage, 0, 100);
      if (parsedPassing === null) {
        return sendError(response, 400, "VALIDATION_ERROR", "passingPercentage must be between 0 and 100.");
      }
      updates.passingPercentage = parsedPassing;
    }
    if (maxAttempts !== undefined) {
      const maxAttemptsCheck = parseMaxAttempts(maxAttempts);
      if (!maxAttemptsCheck.valid) {
        return sendError(response, 400, "VALIDATION_ERROR", maxAttemptsCheck.message);
      }
      updates.maxAttempts = maxAttemptsCheck.value;
    }

    await Quiz.findByIdAndUpdate(
      request.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    const populated = await loadPopulatedQuiz(request.params.id, true);
    return response.status(200).json({
      success: true,
      message: "Quiz updated successfully.",
      data: formatQuiz(populated, true),
    });
  } catch (error) {
    return next(error);
  }
};

const replaceQuizQuestions = async (request, response, next) => {
  try {
    const existing = await Quiz.findById(request.params.id);
    if (!existing) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, existing.createdBy)) {
      return sendError(response, 403, "FORBIDDEN", "You can only update your own quizzes.");
    }
    if (existing.status === "published") {
      return sendError(response, 409, "QUIZ_PUBLISHED", "Unpublish quiz before editing its questions.");
    }

    const qCheck = await validateQuestionSelections((request.body || {}).questions, request.user);
    if (!qCheck.valid) {
      return sendError(response, qCheck.status, qCheck.code, qCheck.message);
    }

    const totalMarks =
      Math.round(qCheck.questions.reduce((sum, item) => sum + item.marks, 0) * 100) / 100;

    await Quiz.findByIdAndUpdate(
      request.params.id,
      { $set: { questions: qCheck.questions, totalMarks } },
      { new: true, runValidators: true }
    );

    const populated = await loadPopulatedQuiz(request.params.id, true);
    return response.status(200).json({
      success: true,
      message: "Quiz questions updated successfully.",
      data: formatQuiz(populated, true),
    });
  } catch (error) {
    return next(error);
  }
};

const publishQuiz = async (request, response, next) => {
  try {
    const quizDoc = await loadPopulatedQuiz(request.params.id, true);
    if (!quizDoc) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, quizDoc.createdBy._id)) {
      return sendError(response, 403, "FORBIDDEN", "You can only publish quizzes you created.");
    }
    if (quizDoc.status === "published") {
      return sendError(response, 409, "ALREADY_PUBLISHED", "Quiz is already published.");
    }
    if (!quizDoc.questions || quizDoc.questions.length === 0) {
      return sendError(response, 400, "NO_QUESTIONS", "Add at least one question before publishing.");
    }

    const frozenQuestions = [];
    const questionIds = [];
    let totalMarks = 0;

    const sortedRefs = quizDoc.questions.slice().sort((a, b) => a.sortOrder - b.sortOrder);
    for (const item of sortedRefs) {
      const q = item.questionId;
      if (!q || !q.text) {
        return sendError(response, 400, "INVALID_QUESTION", "One or more quiz questions no longer exist.");
      }
      totalMarks += Number(item.marks);
      questionIds.push(q._id);
      frozenQuestions.push({
        originalQuestionId: q._id,
        subjectName: q.subjectId ? q.subjectId.name : "",
        subjectCode: q.subjectId ? q.subjectId.code : "",
        text: q.text,
        options: q.options.slice(),
        correctOption: q.correctOption,
        difficulty: q.difficulty,
        marks: Number(item.marks),
        sortOrder: item.sortOrder,
      });
    }

    totalMarks = Math.round(totalMarks * 100) / 100;
    const nextVersion = quizDoc.currentVersionNumber + 1;

    const versionDoc = await new QuizVersion({
      quizId: quizDoc._id,
      versionNumber: nextVersion,
      title: quizDoc.title,
      description: quizDoc.description,
      durationMinutes: quizDoc.durationMinutes,
      passingPercentage: quizDoc.passingPercentage,
      maxAttempts: quizDoc.maxAttempts === null || quizDoc.maxAttempts === undefined ? null : quizDoc.maxAttempts,
      totalMarks,
      publishedBy: request.user.id,
      publishedAt: new Date(),
      questions: frozenQuestions,
    }).save();

    await Question.updateMany({ _id: { $in: questionIds } }, { $inc: { usageCount: 1 } });

    const updated = await Quiz.findOneAndUpdate(
      { _id: quizDoc._id, status: { $ne: "published" } },
      {
        $set: {
          status: "published",
          currentVersionId: versionDoc._id,
          currentVersionNumber: nextVersion,
          totalMarks,
        },
      },
      { new: true }
    );
    if (!updated) {
      return sendError(response, 409, "ALREADY_PUBLISHED", "Quiz was published concurrently.");
    }

    const populated = await loadPopulatedQuiz(quizDoc._id, true);
    return response.status(200).json({
      success: true,
      message: `Quiz published as version ${nextVersion}.`,
      data: formatQuiz(populated, true),
    });
  } catch (error) {
    return next(error);
  }
};

const unpublishQuiz = async (request, response, next) => {
  try {
    const quizDoc = await Quiz.findById(request.params.id);
    if (!quizDoc) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, quizDoc.createdBy)) {
      return sendError(response, 403, "FORBIDDEN", "You can only unpublish quizzes you created.");
    }
    if (quizDoc.status !== "published") {
      return sendError(response, 409, "NOT_PUBLISHED", "Only published quizzes can be unpublished.");
    }

    await Quiz.findByIdAndUpdate(request.params.id, { $set: { status: "unpublished" } });
    const populated = await loadPopulatedQuiz(request.params.id, true);
    return response.status(200).json({
      success: true,
      message: "Quiz unpublished. Existing snapshots remain intact for attempts.",
      data: formatQuiz(populated, true),
    });
  } catch (error) {
    return next(error);
  }
};

const getQuizVersions = async (request, response, next) => {
  try {
    const quizDoc = await Quiz.findById(request.params.id);
    if (!quizDoc) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, quizDoc.createdBy)) {
      return sendError(response, 403, "FORBIDDEN", "You can only view versions of your own quizzes.");
    }

    const versionDocs = await QuizVersion.find({ quizId: request.params.id })
      .populate("publishedBy", "name")
      .sort({ versionNumber: -1 });

    const versions = versionDocs.map((v) => ({
      id: String(v._id),
      quizId: String(v.quizId),
      versionNumber: v.versionNumber,
      title: v.title,
      description: v.description,
      durationMinutes: v.durationMinutes,
      passingPercentage: v.passingPercentage,
      maxAttempts: v.maxAttempts === null || v.maxAttempts === undefined ? null : v.maxAttempts,
      totalMarks: v.totalMarks,
      publishedBy: v.publishedBy ? String(v.publishedBy._id) : null,
      publishedByName: v.publishedBy ? v.publishedBy.name : undefined,
      publishedAt: v.publishedAt instanceof Date ? v.publishedAt.toISOString() : v.publishedAt,
      questions: v.questions.map((q) => ({
        id: String(q._id),
        originalQuestionId: q.originalQuestionId ? String(q.originalQuestionId) : null,
        subjectName: q.subjectName,
        subjectCode: q.subjectCode,
        text: q.text,
        options: q.options,
        correctOption: q.correctOption,
        difficulty: q.difficulty,
        marks: q.marks,
        sortOrder: q.sortOrder,
      })),
    }));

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
    const quizDoc = await Quiz.findById(request.params.id);
    if (!quizDoc) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, quizDoc.createdBy)) {
      return sendError(response, 403, "FORBIDDEN", "You can only delete quizzes you created.");
    }

    const attemptCount = await Attempt.countDocuments({ quizId: request.params.id });
    if (attemptCount > 0) {
      return sendError(
        response,
        409,
        "QUIZ_HAS_ATTEMPTS",
        "Cannot delete a quiz that already has student attempts."
      );
    }

    await QuizVersion.deleteMany({ quizId: request.params.id });
    await Quiz.findByIdAndDelete(request.params.id);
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
