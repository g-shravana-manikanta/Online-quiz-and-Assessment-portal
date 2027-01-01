// Module Owner: Gudivari Reddy Chathurya
const mongoose = require("mongoose");

const quizQuestionSchema = new mongoose.Schema(
  {
    questionId: { type: mongoose.Schema.Types.ObjectId, ref: "Question", required: true },
    marks: { type: Number, required: true, min: 0.25 },
    sortOrder: { type: Number, required: true, default: 1 },
  },
  { _id: false }
);

const quizSchema = new mongoose.Schema(
  {
    title: { type: String, required: true, trim: true, minlength: 3 },
    description: { type: String, default: "", trim: true },
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    durationMinutes: { type: Number, required: true, min: 0.02, max: 300 },
    passingPercentage: { type: Number, default: 40, min: 0, max: 100 },
    maxAttempts: { type: Number, default: null, min: 1 },
    status: { type: String, enum: ["draft", "published", "unpublished"], default: "draft", index: true },
    currentVersionId: { type: mongoose.Schema.Types.ObjectId, ref: "QuizVersion", default: null },
    currentVersionNumber: { type: Number, default: 0 },
    totalMarks: { type: Number, default: 0, min: 0 },
    questions: { type: [quizQuestionSchema], default: [] },
  },
  { timestamps: true, versionKey: false }
);

const Quiz = mongoose.model("Quiz", quizSchema);
module.exports = Quiz;
