// Module Owner: Gudivari Reddy Chathurya
// Immutable quiz version snapshot saved whenever a quiz is published.

const mongoose = require("mongoose");

const frozenQuestionSchema = new mongoose.Schema({
  originalQuestionId: { type: mongoose.Schema.Types.ObjectId, ref: "Question", default: null },
  subjectName: { type: String, required: true },
  subjectCode: { type: String, required: true },
  text: { type: String, required: true },
  options: { type: [String], required: true },
  correctOption: { type: String, required: true },
  difficulty: { type: String, enum: ["easy", "medium", "hard"], required: true },
  marks: { type: Number, required: true, min: 0.25 },
  sortOrder: { type: Number, required: true },
});

const quizVersionSchema = new mongoose.Schema(
  {
    quizId: { type: mongoose.Schema.Types.ObjectId, ref: "Quiz", required: true, index: true },
    versionNumber: { type: Number, required: true },
    title: { type: String, required: true },
    description: { type: String, default: "" },
    durationMinutes: { type: Number, required: true },
    passingPercentage: { type: Number, required: true },
    maxAttempts: { type: Number, default: null, min: 1 },
    totalMarks: { type: Number, required: true },
    publishedBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true },
    publishedAt: { type: Date, default: Date.now },
    questions: { type: [frozenQuestionSchema], required: true },
  },
  { versionKey: false }
);

quizVersionSchema.index({ quizId: 1, versionNumber: 1 }, { unique: true });

const QuizVersion = mongoose.model("QuizVersion", quizVersionSchema);
module.exports = QuizVersion;
