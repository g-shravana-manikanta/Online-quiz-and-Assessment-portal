// Module Owner: Kadiyala Sama Kruthika
// Direct Mongoose Results CRUD with populate(), reports, and streamed cursor CSV export.

const { Readable } = require("stream");
const { pipeline } = require("stream/promises");
const Result = require("../models/Result");
const Attempt = require("../models/Attempt");
const Answer = require("../models/Answer");
const Quiz = require("../models/Quiz");
const QuizVersion = require("../models/QuizVersion");
const { gradeAttempt, roundTwo } = require("../utils/grading");
const { createCsvFormatterStream } = require("../utils/csvStreams");
const { isValidObjectId, parsePositiveInt } = require("../utils/validators");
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

const getAllResults = async (request, response, next) => {
  try {
    const page = parsePositiveInt(request.query.page, 1);
    const limit = parsePositiveInt(request.query.limit, 10);
    const quizId = request.query.quizId ? String(request.query.quizId).trim() : "";
    const requestedStudentId = request.query.studentId
      ? String(request.query.studentId).trim()
      : "";

    if (page === null || limit === null || limit > 100) {
      return sendError(response, 400, "VALIDATION_ERROR", "page must be >= 1 and limit between 1 and 100.");
    }
    if (quizId && !isValidObjectId(quizId)) {
      return sendError(response, 400, "VALIDATION_ERROR", "quizId must be a valid ObjectId.");
    }
    if (requestedStudentId && !isValidObjectId(requestedStudentId)) {
      return sendError(response, 400, "VALIDATION_ERROR", "studentId must be a valid ObjectId.");
    }

    const filter = {};
    if (request.user.role === "student") {
      if (requestedStudentId && requestedStudentId !== request.user.id) {
        return sendError(response, 403, "FORBIDDEN", "Students can only view their own results.");
      }
      filter.studentId = request.user.id;
    } else if (request.user.role === "instructor") {
      const owned = await Quiz.find({ createdBy: request.user.id }).select("_id");
      const ownedIds = owned.map((q) => q._id);
      if (quizId && !ownedIds.some((id) => String(id) === quizId)) {
        return response.status(200).json({
          success: true,
          message: "Results fetched successfully.",
          data: [],
          meta: { page, limit, total: 0, totalPages: 1 },
        });
      }
      filter.quizId = quizId ? quizId : { $in: ownedIds };
      if (requestedStudentId) {
        filter.studentId = requestedStudentId;
      }
    } else if (requestedStudentId) {
      filter.studentId = requestedStudentId;
    }

    if (quizId && !filter.quizId) {
      filter.quizId = quizId;
    }
    if (request.query.passed === "true") {
      filter.passed = true;
    } else if (request.query.passed === "false") {
      filter.passed = false;
    } else if (request.query.passed !== undefined && request.query.passed !== "") {
      return sendError(response, 400, "VALIDATION_ERROR", "passed must be 'true' or 'false'.");
    }

    const skip = (page - 1) * limit;
    const total = await Result.countDocuments(filter);
    const docs = await Result.find(filter)
      .populate("studentId", "name email")
      .populate("quizId", "title createdBy")
      .populate("attemptId", "status startedAt submittedAt")
      .sort({ gradedAt: -1, _id: -1 })
      .skip(skip)
      .limit(limit);

    return response.status(200).json({
      success: true,
      message: "Results fetched successfully.",
      data: docs.map((doc) => formatResult(doc, false)),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    });
  } catch (error) {
    return next(error);
  }
};

const getResultById = async (request, response, next) => {
  try {
    const doc = await Result.findById(request.params.id)
      .populate("studentId", "name email")
      .populate("quizId", "title createdBy")
      .populate("attemptId", "status startedAt submittedAt");

    if (!doc) {
      return sendError(response, 404, "RESULT_NOT_FOUND", "Result not found.");
    }
    if (!canViewStudentRecord(request.user, doc.studentId._id, doc.quizId.createdBy)) {
      return sendError(response, 403, "FORBIDDEN", "You do not have permission to view this result.");
    }

    return response.status(200).json({
      success: true,
      message: "Result fetched successfully.",
      data: formatResult(doc, true),
    });
  } catch (error) {
    return next(error);
  }
};

const createResult = async (request, response, next) => {
  try {
    const { attemptId, remarks = "" } = request.body || {};
    if (!isValidObjectId(attemptId)) {
      return sendError(response, 400, "VALIDATION_ERROR", "Valid MongoDB ObjectId attemptId is required.");
    }

    const attempt = await Attempt.findById(attemptId);
    if (!attempt) {
      return sendError(response, 404, "ATTEMPT_NOT_FOUND", "Attempt not found.");
    }
    if (attempt.status === "in_progress") {
      return sendError(response, 409, "ATTEMPT_IN_PROGRESS", "Finalize attempt before creating a result.");
    }

    const existing = await Result.findOne({ attemptId: attempt._id });
    if (existing) {
      return sendError(response, 409, "RESULT_EXISTS", "A result already exists for this attempt.");
    }

    const version = await QuizVersion.findById(attempt.quizVersionId);
    const answerDocs = await Answer.find({ attemptId: attempt._id });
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
      attempt.deadline.toISOString(),
      version.passingPercentage
    );

    const saved = await new Result({
      attemptId: attempt._id,
      quizId: attempt.quizId,
      quizVersionId: attempt.quizVersionId,
      versionNumber: attempt.versionNumber,
      studentId: attempt.studentId,
      ...graded,
      remarks: typeof remarks === "string" ? remarks.trim() : "",
      gradedAt: new Date(),
    }).save();

    const populated = await Result.findById(saved._id)
      .populate("studentId", "name email")
      .populate("quizId", "title createdBy")
      .populate("attemptId", "status startedAt submittedAt");

    return response.status(201).json({
      success: true,
      message: "Result created from server-side grading.",
      data: formatResult(populated, true),
    });
  } catch (error) {
    return next(error);
  }
};

const updateResult = async (request, response, next) => {
  try {
    const existing = await Result.findById(request.params.id);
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

    const updates = {};
    if (body.remarks !== undefined) {
      if (typeof body.remarks !== "string") {
        return sendError(response, 400, "VALIDATION_ERROR", "remarks must be a string.");
      }
      updates.remarks = body.remarks.trim();
    }

    if (body.regrade === true) {
      const attempt = await Attempt.findById(existing.attemptId);
      const version = await QuizVersion.findById(existing.quizVersionId);
      const answerDocs = await Answer.find({ attemptId: existing.attemptId });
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
        attempt.deadline.toISOString(),
        version.passingPercentage
      );
      Object.assign(updates, graded);
    }

    const updated = await Result.findByIdAndUpdate(
      request.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    )
      .populate("studentId", "name email")
      .populate("quizId", "title createdBy")
      .populate("attemptId", "status startedAt submittedAt");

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
    const deleted = await Result.findByIdAndDelete(request.params.id);
    if (!deleted) {
      return sendError(response, 404, "RESULT_NOT_FOUND", "Result not found.");
    }
    return response.status(204).send();
  } catch (error) {
    return next(error);
  }
};

const getQuizReport = async (request, response, next) => {
  try {
    const quizId = request.params.quizId;
    const quiz = await Quiz.findById(quizId);
    if (!quiz) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, quiz.createdBy)) {
      return sendError(response, 403, "FORBIDDEN", "You can only view reports for your own quizzes.");
    }

    const [attempts, results] = await Promise.all([
      Attempt.find({ quizId }).select("status"),
      Result.find({ quizId }),
    ]);

    const counts = { submitted: 0, timed_out: 0, in_progress: 0 };
    for (const a of attempts) {
      if (counts[a.status] !== undefined) {
        counts[a.status] += 1;
      }
    }

    const totalResults = results.length;
    let scoreSum = 0;
    let percentageSum = 0;
    let highestScore = totalResults > 0 ? results[0].earnedMarks : 0;
    let lowestScore = totalResults > 0 ? results[0].earnedMarks : 0;
    let passCount = 0;
    let failCount = 0;
    const statsMap = new Map();

    for (const doc of results) {
      scoreSum += doc.earnedMarks;
      percentageSum += doc.percentage;
      if (doc.earnedMarks > highestScore) highestScore = doc.earnedMarks;
      if (doc.earnedMarks < lowestScore) lowestScore = doc.earnedMarks;
      if (doc.passed) passCount += 1;
      else failCount += 1;

      for (const item of doc.breakdown || []) {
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
        if (item.selectedOption === null) stat.unansweredCount += 1;
        else if (item.isCorrect) stat.correctCount += 1;
        else stat.incorrectCount += 1;
      }
    }

    return response.status(200).json({
      success: true,
      message: "Quiz performance report generated successfully.",
      data: {
        quiz: {
          id: String(quiz._id),
          title: quiz.title,
          status: quiz.status,
          currentVersionNumber: quiz.currentVersionNumber,
          passingPercentage: quiz.passingPercentage,
          totalMarks: quiz.totalMarks,
        },
        totalAttempts: attempts.length,
        submittedAttempts: counts.submitted,
        timedOutAttempts: counts.timed_out,
        inProgressAttempts: counts.in_progress,
        totalResults,
        averageScore: totalResults > 0 ? roundTwo(scoreSum / totalResults) : 0,
        averagePercentage: totalResults > 0 ? roundTwo(percentageSum / totalResults) : 0,
        highestScore: totalResults > 0 ? roundTwo(highestScore) : 0,
        lowestScore: totalResults > 0 ? roundTwo(lowestScore) : 0,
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
  const cursor = Result.find({ quizId })
    .populate("studentId", "name email")
    .populate("quizId", "title")
    .populate("attemptId", "status startedAt submittedAt")
    .sort({ _id: 1 })
    .cursor();

  for await (const doc of cursor) {
    yield {
      resultId: String(doc._id),
      quizTitle: doc.quizId ? doc.quizId.title : "",
      versionNumber: doc.versionNumber,
      attemptId: doc.attemptId ? String(doc.attemptId._id) : String(doc.attemptId),
      attemptStatus: doc.attemptId ? doc.attemptId.status : "",
      studentName: doc.studentId ? doc.studentId.name : "",
      studentEmail: doc.studentId ? doc.studentId.email : "",
      earnedMarks: doc.earnedMarks,
      totalMarks: doc.totalMarks,
      percentage: doc.percentage,
      passingPercentage: doc.passingPercentage,
      passed: doc.passed ? "PASS" : "FAIL",
      correctCount: doc.correctCount,
      incorrectCount: doc.incorrectCount,
      unansweredCount: doc.unansweredCount,
      startedAt:
        doc.attemptId && doc.attemptId.startedAt instanceof Date
          ? doc.attemptId.startedAt.toISOString()
          : "",
      submittedAt:
        doc.attemptId && doc.attemptId.submittedAt instanceof Date
          ? doc.attemptId.submittedAt.toISOString()
          : "",
      gradedAt: doc.gradedAt instanceof Date ? doc.gradedAt.toISOString() : "",
      remarks: doc.remarks || "",
    };
  }
}

const exportQuizResultsCsv = async (request, response, next) => {
  try {
    const quizId = request.params.quizId;
    const quiz = await Quiz.findById(quizId);
    if (!quiz) {
      return sendError(response, 404, "QUIZ_NOT_FOUND", "Quiz not found.");
    }
    if (!isOwnerOrAdmin(request.user, quiz.createdBy)) {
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
