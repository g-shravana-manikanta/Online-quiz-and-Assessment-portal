// Module Owner: Kadiyala Sama Kruthika
// Unique attemptId index guarantees at most one result per attempt.

const mongoose = require("mongoose");

const breakdownItemSchema = new mongoose.Schema(
  {
    versionQuestionId: { type: String, required: true },
    originalQuestionId: { type: String, default: null },
    questionText: { type: String, required: true },
    selectedOption: { type: String, default: null },
    correctOption: { type: String, required: true },
    isCorrect: { type: Boolean, required: true },
    marksAwarded: { type: Number, required: true },
    maxMarks: { type: Number, required: true },
  },
  { _id: false }
);

const resultSchema = new mongoose.Schema(
  {
    attemptId: { type: mongoose.Schema.Types.ObjectId, ref: "Attempt", required: true, unique: true },
    quizId: { type: mongoose.Schema.Types.ObjectId, ref: "Quiz", required: true, index: true },
    quizVersionId: { type: mongoose.Schema.Types.ObjectId, ref: "QuizVersion", required: true },
    versionNumber: { type: Number, required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    earnedMarks: { type: Number, required: true, min: 0 },
    totalMarks: { type: Number, required: true, min: 0.25 },
    percentage: { type: Number, required: true, min: 0, max: 100 },
    passingPercentage: { type: Number, required: true, min: 0, max: 100 },
    passed: { type: Boolean, required: true },
    correctCount: { type: Number, default: 0 },
    incorrectCount: { type: Number, default: 0 },
    unansweredCount: { type: Number, default: 0 },
    breakdown: { type: [breakdownItemSchema], default: [] },
    remarks: { type: String, default: "", trim: true },
    gradedAt: { type: Date, default: Date.now },
  },
  { timestamps: true, versionKey: false }
);

const Result = mongoose.model("Result", resultSchema);
module.exports = Result;
