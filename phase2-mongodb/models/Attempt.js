// Module Owner: Gurram Shravana Manikanta
const mongoose = require("mongoose");

const attemptSchema = new mongoose.Schema(
  {
    quizId: { type: mongoose.Schema.Types.ObjectId, ref: "Quiz", required: true, index: true },
    quizVersionId: { type: mongoose.Schema.Types.ObjectId, ref: "QuizVersion", required: true },
    versionNumber: { type: Number, required: true },
    studentId: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    startedAt: { type: Date, required: true },
    deadline: { type: Date, required: true },
    submittedAt: { type: Date, default: null },
    status: { type: String, enum: ["in_progress", "submitted", "timed_out"], default: "in_progress", index: true },
  },
  { timestamps: true, versionKey: false }
);

attemptSchema.index(
  { quizId: 1, studentId: 1 },
  { unique: true, partialFilterExpression: { status: "in_progress" } }
);

const Attempt = mongoose.model("Attempt", attemptSchema);
module.exports = Attempt;
