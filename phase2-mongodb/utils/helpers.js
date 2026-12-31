// Shared helper functions used across middlewares and controllers (Phase 2: MongoDB).
// Plain CommonJS arrow functions matching the NxtWave reading material style.

// Sends the standard error JSON shape without repeating object literals.
const sendError = (response, status, code, message, details) => {
  const error = { code, message };
  if (details !== undefined) {
    error.details = details;
  }
  return response.status(status).json({
    success: false,
    error,
  });
};

// Checks whether the signed-in user is an admin or owns the record.
const isOwnerOrAdmin = (user, ownerId) => {
  if (!user) {
    return false;
  }
  return user.role === "admin" || String(ownerId) === String(user.id);
};

// Checks whether the signed-in user can view a student's attempt or result.
const canViewStudentRecord = (user, studentId, quizOwnerId) => {
  if (!user) {
    return false;
  }
  if (user.role === "admin") {
    return true;
  }
  if (String(studentId) === String(user.id)) {
    return true;
  }
  return user.role === "instructor" && String(quizOwnerId) === String(user.id);
};

// Formats a populated Mongoose Result document (used by attemptController and resultController).
const formatResult = (doc, includeBreakdown = true) => {
  const studentPop = doc.studentId && typeof doc.studentId === "object" && doc.studentId.name;
  const quizPop = doc.quizId && typeof doc.quizId === "object" && doc.quizId.title;
  const attemptPop = doc.attemptId && typeof doc.attemptId === "object" && doc.attemptId.status;

  const result = {
    id: String(doc._id),
    attemptId: attemptPop ? String(doc.attemptId._id) : String(doc.attemptId),
    attemptStatus: attemptPop ? doc.attemptId.status : undefined,
    startedAt:
      attemptPop && doc.attemptId.startedAt instanceof Date
        ? doc.attemptId.startedAt.toISOString()
        : undefined,
    submittedAt:
      attemptPop && doc.attemptId.submittedAt instanceof Date
        ? doc.attemptId.submittedAt.toISOString()
        : undefined,
    quizId: quizPop ? String(doc.quizId._id) : String(doc.quizId),
    quizTitle: quizPop ? doc.quizId.title : undefined,
    quizOwnerId: quizPop ? String(doc.quizId.createdBy) : undefined,
    quizVersionId: String(doc.quizVersionId),
    versionNumber: doc.versionNumber,
    studentId: studentPop ? String(doc.studentId._id) : String(doc.studentId),
    student: studentPop
      ? { id: String(doc.studentId._id), name: doc.studentId.name, email: doc.studentId.email }
      : undefined,
    earnedMarks: doc.earnedMarks,
    totalMarks: doc.totalMarks,
    percentage: doc.percentage,
    passingPercentage: doc.passingPercentage,
    passed: Boolean(doc.passed),
    correctCount: doc.correctCount,
    incorrectCount: doc.incorrectCount,
    unansweredCount: doc.unansweredCount,
    remarks: doc.remarks,
    gradedAt: doc.gradedAt instanceof Date ? doc.gradedAt.toISOString() : doc.gradedAt,
    updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt,
  };

  if (includeBreakdown) {
    result.breakdown = doc.breakdown;
  }

  return result;
};

module.exports = {
  sendError,
  isOwnerOrAdmin,
  canViewStudentRecord,
  formatResult,
};
