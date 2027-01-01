// Module Owner: Gurram Shravana Manikanta
const mongoose = require("mongoose");

const answerSchema = new mongoose.Schema(
  {
    attemptId: { type: mongoose.Schema.Types.ObjectId, ref: "Attempt", required: true, index: true },
    versionQuestionId: { type: mongoose.Schema.Types.ObjectId, required: true },
    selectedOption: { type: String, required: true, trim: true },
    savedAt: { type: Date, required: true },
  },
  { versionKey: false }
);

answerSchema.index({ attemptId: 1, versionQuestionId: 1 }, { unique: true });

const Answer = mongoose.model("Answer", answerSchema);
module.exports = Answer;
