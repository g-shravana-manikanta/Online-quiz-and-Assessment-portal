// Shared helper functions used across middlewares and controllers (Phase 1: SQLite).
// Plain CommonJS arrow functions matching the NxtWave reading material style.

const { safeJsonParse } = require("./validators");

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

// Formats a joined SQLite result row (used by attemptController and resultController).
const formatResult = (row, includeBreakdown = true) => {
  const result = {
    id: row.id,
    attemptId: row.attempt_id,
    attemptStatus: row.attempt_status,
    startedAt: row.started_at,
    submittedAt: row.submitted_at,
    quizId: row.quiz_id,
    quizTitle: row.quiz_title,
    quizOwnerId: row.quiz_owner_id,
    quizVersionId: row.quiz_version_id,
    versionNumber: row.version_number,
    studentId: row.student_id,
    student: {
      id: row.student_id,
      name: row.student_name,
      email: row.student_email,
    },
    earnedMarks: row.earned_marks,
    totalMarks: row.total_marks,
    percentage: row.percentage,
    passingPercentage: row.passing_percentage,
    passed: row.passed === 1,
    correctCount: row.correct_count,
    incorrectCount: row.incorrect_count,
    unansweredCount: row.unanswered_count,
    remarks: row.remarks,
    gradedAt: row.graded_at,
    updatedAt: row.updated_at,
  };

  if (includeBreakdown) {
    result.breakdown = safeJsonParse(row.breakdown_json, []);
  }

  return result;
};

module.exports = {
  sendError,
  isOwnerOrAdmin,
  canViewStudentRecord,
  formatResult,
};
