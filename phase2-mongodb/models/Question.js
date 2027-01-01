// Module Owner: Diviti Bharadwaj
// Stores numeric difficultyRank (easy=1, medium=2, hard=3) for logical difficulty sorting.

const mongoose = require("mongoose");
const { DIFFICULTY_RANK } = require("../utils/validators");

const questionSchema = new mongoose.Schema(
  {
    subjectId: { type: mongoose.Schema.Types.ObjectId, ref: "Subject", required: true, index: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", required: true, index: true },
    text: { type: String, required: true, trim: true, minlength: 3 },
    options: {
      type: [String],
      required: true,
      validate: {
        validator: (value) => Array.isArray(value) && value.length >= 2 && value.length <= 6,
        message: "options must contain between 2 and 6 choices.",
      },
    },
    correctOption: { type: String, required: true, trim: true },
    difficulty: { type: String, required: true, enum: ["easy", "medium", "hard"], lowercase: true },
    difficultyRank: { type: Number, required: true, enum: [1, 2, 3], default: 1 },
    tags: { type: [String], default: [], index: true },
    usageCount: { type: Number, default: 0, min: 0 },
  },
  { timestamps: true, versionKey: false }
);

questionSchema.pre("validate", function setRank(next) {
  if (this.difficulty && DIFFICULTY_RANK[this.difficulty]) {
    this.difficultyRank = DIFFICULTY_RANK[this.difficulty];
  }
  next();
});

const Question = mongoose.model("Question", questionSchema);
module.exports = Question;
