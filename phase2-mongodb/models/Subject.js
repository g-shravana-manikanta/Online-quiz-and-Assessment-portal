// Module Owner: Diviti Bharadwaj
const mongoose = require("mongoose");

const subjectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, unique: true, trim: true, minlength: 2 },
    code: { type: String, required: true, unique: true, uppercase: true, trim: true, minlength: 2 },
    description: { type: String, default: "", trim: true },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true, versionKey: false }
);

const Subject = mongoose.model("Subject", subjectSchema);
module.exports = Subject;
