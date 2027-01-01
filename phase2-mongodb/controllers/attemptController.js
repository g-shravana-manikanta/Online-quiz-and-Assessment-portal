// Module Owner: Gurram Shravana Manikanta
// Direct Mongoose Attempt & Answer handling with atomic conditional submit.

const Quiz = require("../models/Quiz");
const QuizVersion = require("../models/QuizVersion");
const Attempt = require("../models/Attempt");
const Answer = require("../models/Answer");
const Result = require("../models/Result");
const { gradeAttempt } = require("../utils/grading");
const { isNonEmptyString, isValidObjectId, parsePositiveInt } = require("../utils/validators");
const { sendError, canViewStudentRecord, formatResult } = require("../utils/helpers");

const attemptQueues = new Map();

// Runs saveAnswer and submitAttempt one after another for the same attemptId
// so a save that returns 200 is always written before submit grades answers.
const runForAttempt = async (attemptId, task) => {
  const key = String(attemptId);
  const previous = attemptQueues.get(key) || Promise.resolve();
  let releaseCurrent;
  const current = new Promise((resolve) => {
    releaseCurrent = resolve;
  });
  const tail = previous.then(
    () => current,
    () => current
  );
  attemptQueues.set(key, tail);

  await previous;
  try {
    return await task();
  } finally {
    releaseCurrent();
    if (attemptQueues.get(key) === tail) {
      attemptQueues.delete(key);
    }
  }
};

const formatAttempt = (doc) => {
  const quizPop = doc.quizId && typeof doc.quizId === "object" && doc.quizId.title;
  const studentPop = doc.studentId && typeof doc.studentId === "object" && doc.studentId.name;

  return {
    id: String(doc._id),
    quizId: quizPop ? String(doc.quizId._id) : String(doc.quizId),
    quizTitle: quizPop ? doc.quizId.title : undefined,
    quizOwnerId: quizPop ? String(doc.quizId.createdBy) : undefined,
    quizVersionId: String(doc.quizVersionId),
    versionNumber: doc.versionNumber,
    studentId: studentPop ? String(doc.studentId._id) : String(doc.studentId),
    studentName: studentPop ? doc.studentId.name : undefined,
    studentEmail: studentPop ? doc.studentId.email : undefined,
    startedAt: doc.startedAt instanceof Date ? doc.startedAt.toISOString() : doc.startedAt,
    deadline: doc.deadline instanceof Date ? doc.deadline.toISOString() : doc.deadline,
    submittedAt: doc.submittedAt instanceof Date ? doc.submittedAt.toISOString() : doc.submittedAt,
    status: doc.status,
    createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt,
  };
};

const formatQuestionsWithoutKeys = (frozenQuestions, answerDocs = []) => {
  const savedMap = new Map();
  for (const ans of answerDocs) {
    savedMap.set(String(ans.versionQuestionId), {
      selectedOption: ans.selectedOption,
      savedAt: ans.savedAt instanceof Date ? ans.savedAt.toISOString() : ans.savedAt,
    });
  }

  return frozenQuestions
    .slice()
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .map((q) => ({
      questionId: String(q._id),
      originalQuestionId: q.originalQuestionId ? String(q.originalQuestionId) : null,
      subjectName: q.subjectName,
      subjectCode: q.subjectCode,
      text: q.text,
      options: q.options,
      difficulty: q.difficulty,
      marks: q.marks,
      sortOrder: q.sortOrder,
      savedAnswer: savedMap.get(String(q._id)) || null,
    }));
};

const startAttempt = async (request, response, next) => {
  try {
    const quizId = request.params.quizId;
    const quiz = await Quiz.findById(quizId);

    if (!quiz) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (quiz.status !== "published" || !quiz.currentVersionId) {
      return sendError(response, 409, "QUIZ_NOT_PUBLISHED", "Only published quizzes can be attempted.");
    }

    const activeAttempt = await Attempt.findOne({
      quizId,
      studentId: request.user.id,
      status: "in_progress",
    });
    if (activeAttempt) {
      if (Date.now() > activeAttempt.deadline.getTime()) {
        await finalizeAttempt(activeAttempt._id, null);
      } else {
        return sendError(
          response,
          409,
          "ACTIVE_ATTEMPT_EXISTS",
          "You already have an in-progress attempt for this quiz.",
          { attemptId: String(activeAttempt._id), deadline: activeAttempt.deadline.toISOString() }
        );
      }
    }

    // Enforce per-quiz maxAttempts across all versions (null means unlimited).
    if (quiz.maxAttempts !== null && quiz.maxAttempts !== undefined) {
      const attemptsUsed = await Attempt.countDocuments({
        quizId,
        studentId: request.user.id,
      });
      if (attemptsUsed >= quiz.maxAttempts) {
        return sendError(
          response,
          409,
          "MAX_ATTEMPTS_REACHED",
          `Maximum allowed attempts (${quiz.maxAttempts}) reached for this quiz.`,
          { attemptsUsed, maxAttempts: quiz.maxAttempts }
        );
      }
    }

    const version = await QuizVersion.findById(quiz.currentVersionId);
    const startedAt = new Date();
    const deadline = new Date(startedAt.getTime() + Number(version.durationMinutes) * 60 * 1000);

    let saved;
    try {
      saved = await new Attempt({
        quizId: quiz._id,
        quizVersionId: version._id,
        versionNumber: version.versionNumber,
        studentId: request.user.id,
        startedAt,
        deadline,
        submittedAt: null,
        status: "in_progress",
      }).save();
    } catch (saveError) {
      if (saveError && saveError.code === 11000) {
        const existingActive = await Attempt.findOne({
          quizId,
          studentId: request.user.id,
          status: "in_progress",
        });
        const details = existingActive
          ? {
              attemptId: String(existingActive._id),
              deadline: existingActive.deadline.toISOString(),
            }
          : undefined;
        return sendError(
          response,
          409,
          "ACTIVE_ATTEMPT_EXISTS",
          "You already have an in-progress attempt for this quiz.",
          details
        );
      }
      throw saveError;
    }

    const populated = await Attempt.findById(saved._id)
      .populate("quizId", "title createdBy")
      .populate("studentId", "name email");

    return response.status(201).json({
      success: true,
      message: "Quiz attempt started successfully.",
      data: {
        attempt: formatAttempt(populated),
        questions: formatQuestionsWithoutKeys(version.questions),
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
    const quizId = request.query.quizId ? String(request.query.quizId).trim() : "";

    if (page === null || limit === null || limit > 100) {
      return sendError(response, 400, "VALIDATION_ERROR", "page must be >= 1 and limit between 1 and 100.");
    }
    if (quizId && !isValidObjectId(quizId)) {
      return sendError(response, 400, "VALIDATION_ERROR", "quizId must be a valid ObjectId.");
    }

    const filter = {};
    if (request.user.role === "student") {
      filter.studentId = request.user.id;
    } else if (request.user.role === "instructor") {
      const owned = await Quiz.find({ createdBy: request.user.id }).select("_id");
      const ownedIds = owned.map((item) => item._id);
      if (quizId && !ownedIds.some((id) => String(id) === quizId)) {
        return response.status(200).json({
          success: true,
          message: "Attempts fetched successfully.",
          data: [],
          meta: { page, limit, total: 0, totalPages: 1 },
        });
      }
      filter.quizId = quizId ? quizId : { $in: ownedIds };
    }
    if (quizId && !filter.quizId) {
      filter.quizId = quizId;
    }

    const skip = (page - 1) * limit;
    const total = await Attempt.countDocuments(filter);
    const docs = await Attempt.find(filter)
      .populate("quizId", "title createdBy")
      .populate("studentId", "name email")
      .sort({ startedAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit);

    return response.status(200).json({
      success: true,
      message: "Attempts fetched successfully.",
      data: docs.map(formatAttempt),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    });
  } catch (error) {
    return next(error);
  }
};

const getAttemptById = async (request, response, next) => {
  try {
    await finalizeAttemptIfExpired(request.params.id);
    const doc = await Attempt.findById(request.params.id)
      .populate("quizId", "title createdBy")
      .populate("studentId", "name email");

    if (!doc) {
      return sendError(response, 404, "ATTEMPT_NOT_FOUND", "Attempt not found.");
    }
    if (!canViewStudentRecord(request.user, doc.studentId._id, doc.quizId.createdBy)) {
      return sendError(response, 403, "FORBIDDEN", "You do not have permission to view this attempt.");
    }

    return response.status(200).json({
      success: true,
      message: "Attempt fetched successfully.",
      data: formatAttempt(doc),
    });
  } catch (error) {
    return next(error);
  }
};

const getAttemptQuestions = async (request, response, next) => {
  try {
    await finalizeAttemptIfExpired(request.params.id);
    const doc = await Attempt.findById(request.params.id)
      .populate("quizId", "title createdBy")
      .populate("studentId", "name email");

    if (!doc) {
      return sendError(response, 404, "ATTEMPT_NOT_FOUND", "Attempt not found.");
    }
    if (!canViewStudentRecord(request.user, doc.studentId._id, doc.quizId.createdBy)) {
      return sendError(response, 403, "FORBIDDEN", "You do not have permission to view these questions.");
    }

    const version = await QuizVersion.findById(doc.quizVersionId);
    const savedAnswers = await Answer.find({ attemptId: doc._id });

    return response.status(200).json({
      success: true,
      message: "Attempt questions fetched successfully.",
      data: {
        attemptId: String(doc._id),
        quizId: String(doc.quizId._id),
        versionNumber: doc.versionNumber,
        status: doc.status,
        startedAt: doc.startedAt.toISOString(),
        deadline: doc.deadline.toISOString(),
        isExpired: Date.now() > doc.deadline.getTime(),
        questions: formatQuestionsWithoutKeys(version.questions, savedAnswers),
      },
    });
  } catch (error) {
    return next(error);
  }
};

const saveAnswer = async (request, response, next) => {
  return runForAttempt(request.params.id, async () => {
    try {
      const attempt = await Attempt.findById(request.params.id);
      if (!attempt) {
        return sendError(response, 404, "ATTEMPT_NOT_FOUND", "Attempt not found.");
      }
      if (String(attempt.studentId) !== request.user.id) {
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

      const now = new Date();
      if (now.getTime() > attempt.deadline.getTime()) {
        return sendError(
          response,
          409,
          "ATTEMPT_EXPIRED",
          "The attempt deadline has passed. Answers can no longer be saved."
        );
      }

      const { questionId, selectedOption } = request.body || {};
      if (!isValidObjectId(questionId)) {
        return sendError(response, 400, "VALIDATION_ERROR", "Valid MongoDB ObjectId questionId is required.");
      }
      if (!isNonEmptyString(selectedOption, 1)) {
        return sendError(response, 400, "VALIDATION_ERROR", "selectedOption is required.");
      }

      const version = await QuizVersion.findById(attempt.quizVersionId);
      const targetQuestion = version.questions.find((q) => String(q._id) === String(questionId));
      if (!targetQuestion) {
        return sendError(
          response,
          400,
          "INVALID_QUESTION",
          "This question does not belong to the attempt quiz version."
        );
      }

      const trimmedOption = selectedOption.trim();
      if (!targetQuestion.options.includes(trimmedOption)) {
        return sendError(
          response,
          400,
          "INVALID_OPTION",
          "selectedOption does not match any valid choice for this question."
        );
      }

      const savedAnswer = await Answer.findOneAndUpdate(
        { attemptId: attempt._id, versionQuestionId: targetQuestion._id },
        { $set: { selectedOption: trimmedOption, savedAt: now } },
        { new: true, upsert: true, runValidators: true }
      );

      return response.status(200).json({
        success: true,
        message: "Answer saved successfully.",
        data: {
          attemptId: String(savedAnswer.attemptId),
          questionId: String(savedAnswer.versionQuestionId),
          selectedOption: savedAnswer.selectedOption,
          savedAt: savedAnswer.savedAt.toISOString(),
        },
      });
    } catch (error) {
      return next(error);
    }
  });
};

// Finalizes and grades one attempt inside the per-attempt queue so auto-expiry,
// saveAnswer, and submitAttempt never race for the same attemptId.
// When requestingUser is null (auto-expiry), only finalizes expired in_progress attempts.
const finalizeAttempt = async (attemptId, requestingUser = null) => {
  return runForAttempt(attemptId, async () => {
    const attempt = await Attempt.findById(attemptId);
    if (!attempt) {
      return { ok: false, status: 404, code: "ATTEMPT_NOT_FOUND", message: "Attempt not found." };
    }
    if (requestingUser && String(attempt.studentId) !== requestingUser.id) {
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

    const now = new Date();
    const isExpired = now.getTime() > attempt.deadline.getTime();
    if (!requestingUser && !isExpired) {
      return { ok: false, status: 200, code: "NOT_EXPIRED", message: "Attempt is still active." };
    }

    const finalStatus = isExpired ? "timed_out" : "submitted";

    // Atomic conditional transition: only one concurrent caller can win this update.
    const lockedAttempt = await Attempt.findOneAndUpdate(
      { _id: attempt._id, status: "in_progress" },
      { $set: { status: finalStatus, submittedAt: now } },
      { new: true }
    );
    if (!lockedAttempt) {
      return {
        ok: false,
        status: 409,
        code: "ATTEMPT_ALREADY_FINALIZED",
        message: "Attempt was already submitted concurrently.",
      };
    }

    const version = await QuizVersion.findById(lockedAttempt.quizVersionId);
    const answerDocs = await Answer.find({ attemptId: lockedAttempt._id });

    const graded = gradeAttempt(
      version.questions.map((q) => ({
        id: String(q._id),
        originalQuestionId: q.originalQuestionId ? String(q.originalQuestionId) : null,
        text: q.text,
        correctOption: q.correctOption,
        marks: q.marks,
      })),
      answerDocs.map((a) => ({
        versionQuestionId: String(a.versionQuestionId),
        selectedOption: a.selectedOption,
        savedAt: a.savedAt.toISOString(),
      })),
      lockedAttempt.deadline.toISOString(),
      version.passingPercentage
    );

    const savedResult = await new Result({
      attemptId: lockedAttempt._id,
      quizId: lockedAttempt.quizId,
      quizVersionId: lockedAttempt.quizVersionId,
      versionNumber: lockedAttempt.versionNumber,
      studentId: lockedAttempt.studentId,
      ...graded,
      remarks: "",
      gradedAt: now,
    }).save();

    return { ok: true, resultId: savedResult._id, finalStatus };
  });
};

const finalizeAttemptIfExpired = async (attemptId) => {
  const attempt = await Attempt.findById(attemptId).select("_id status deadline");
  if (
    attempt &&
    attempt.status === "in_progress" &&
    Date.now() > attempt.deadline.getTime()
  ) {
    await finalizeAttempt(attempt._id, null);
  }
};

// Automatically finalizes all expired in_progress attempts (called on a timer in server.js).
const finalizeExpiredAttempts = async () => {
  const expiredDocs = await Attempt.find({
    status: "in_progress",
    deadline: { $lt: new Date() },
  }).select("_id");

  let finalizedCount = 0;
  for (const doc of expiredDocs) {
    try {
      const outcome = await finalizeAttempt(doc._id, null);
      if (outcome.ok) {
        finalizedCount += 1;
      }
    } catch (error) {
      console.error(`Auto-finalize failed for attempt ${doc._id}:`, error.message);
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

    const populatedAttempt = await Attempt.findById(attemptId)
      .populate("quizId", "title createdBy")
      .populate("studentId", "name email");
    const populatedResult = await Result.findById(outcome.resultId)
      .populate("studentId", "name email")
      .populate("quizId", "title createdBy")
      .populate("attemptId", "status startedAt submittedAt");

    const message =
      outcome.finalStatus === "timed_out"
        ? "Attempt deadline passed. Finalized with saved on-time answers only."
        : "Attempt submitted and auto-graded successfully.";

    return response.status(200).json({
      success: true,
      message,
      data: {
        attempt: formatAttempt(populatedAttempt),
        result: formatResult(populatedResult, true),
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
