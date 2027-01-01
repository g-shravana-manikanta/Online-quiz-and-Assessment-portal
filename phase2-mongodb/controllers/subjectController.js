// Module Owner: Diviti Bharadwaj
// Direct Mongoose CRUD on Subject model.

const Subject = require("../models/Subject");
const Question = require("../models/Question");
const Quiz = require("../models/Quiz");
const { isNonEmptyString, escapeRegex, parsePositiveInt } = require("../utils/validators");
const { sendError, isOwnerOrAdmin } = require("../utils/helpers");

const formatSubject = (doc) => ({
  id: String(doc._id),
  name: doc.name,
  code: doc.code,
  description: doc.description,
  createdBy: doc.createdBy ? String(doc.createdBy) : null,
  createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
  updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt,
});

const getAllSubjects = async (request, response, next) => {
  try {
    const page = parsePositiveInt(request.query.page, 1);
    const limit = parsePositiveInt(request.query.limit, 20);
    const search = request.query.search ? String(request.query.search).trim() : "";

    if (page === null || limit === null || limit > 100) {
      return sendError(response, 400, "VALIDATION_ERROR", "page must be >= 1 and limit between 1 and 100.");
    }

    const filter = {};
    if (search) {
      const regex = new RegExp(escapeRegex(search), "i");
      filter.$or = [{ name: regex }, { code: regex }, { description: regex }];
    }

    const skip = (page - 1) * limit;
    const total = await Subject.countDocuments(filter);
    const docs = await Subject.find(filter).sort({ name: 1 }).skip(skip).limit(limit);

    return response.status(200).json({
      success: true,
      message: "Subjects fetched successfully.",
      data: docs.map(formatSubject),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    });
  } catch (error) {
    return next(error);
  }
};

const getSubjectById = async (request, response, next) => {
  try {
    const doc = await Subject.findById(request.params.id);
    if (!doc) {
      return sendError(response, 404, "SUBJECT_NOT_FOUND", "Subject not found.");
    }

    return response.status(200).json({
      success: true,
      message: "Subject fetched successfully.",
      data: formatSubject(doc),
    });
  } catch (error) {
    return next(error);
  }
};

const createSubject = async (request, response, next) => {
  try {
    const { name, code, description = "" } = request.body || {};

    if (!isNonEmptyString(name, 2)) {
      return sendError(response, 400, "VALIDATION_ERROR", "Subject name must be at least 2 characters.");
    }
    if (!isNonEmptyString(code, 2)) {
      return sendError(response, 400, "VALIDATION_ERROR", "Subject code must be at least 2 characters.");
    }
    if (typeof description !== "string") {
      return sendError(response, 400, "VALIDATION_ERROR", "description must be a string.");
    }

    const saved = await new Subject({
      name: name.trim(),
      code: code.trim().toUpperCase(),
      description: description.trim(),
      createdBy: request.user.id,
    }).save();

    return response.status(201).json({
      success: true,
      message: "Subject created successfully.",
      data: formatSubject(saved),
    });
  } catch (error) {
    return next(error);
  }
};

const updateSubject = async (request, response, next) => {
  try {
    const existing = await Subject.findById(request.params.id);
    if (!existing) {
      return sendError(response, 404, "SUBJECT_NOT_FOUND", "Subject not found.");
    }
    if (!isOwnerOrAdmin(request.user, existing.createdBy)) {
      return sendError(response, 403, "FORBIDDEN", "You can only update subjects you created.");
    }

    const { name, code, description } = request.body || {};
    const updates = {};

    if (name !== undefined) {
      if (!isNonEmptyString(name, 2)) {
        return sendError(response, 400, "VALIDATION_ERROR", "Subject name must be at least 2 characters.");
      }
      updates.name = name.trim();
    }
    if (code !== undefined) {
      if (!isNonEmptyString(code, 2)) {
        return sendError(response, 400, "VALIDATION_ERROR", "Subject code must be at least 2 characters.");
      }
      updates.code = code.trim().toUpperCase();
    }
    if (description !== undefined) {
      if (typeof description !== "string") {
        return sendError(response, 400, "VALIDATION_ERROR", "description must be a string.");
      }
      updates.description = description.trim();
    }

    const updated = await Subject.findByIdAndUpdate(
      request.params.id,
      { $set: updates },
      { new: true, runValidators: true }
    );

    return response.status(200).json({
      success: true,
      message: "Subject updated successfully.",
      data: formatSubject(updated),
    });
  } catch (error) {
    return next(error);
  }
};

const deleteSubject = async (request, response, next) => {
  try {
    const existing = await Subject.findById(request.params.id);
    if (!existing) {
      return sendError(response, 404, "SUBJECT_NOT_FOUND", "Subject not found.");
    }
    if (!isOwnerOrAdmin(request.user, existing.createdBy)) {
      return sendError(response, 403, "FORBIDDEN", "You can only delete subjects you created.");
    }

    const [qCount, qzCount] = await Promise.all([
      Question.countDocuments({ subjectId: request.params.id }),
      Quiz.countDocuments({ subjectId: request.params.id }),
    ]);
    if (qCount > 0 || qzCount > 0) {
      return sendError(
        response,
        409,
        "FOREIGN_KEY_CONFLICT",
        "Cannot delete subject referenced by existing questions or quizzes."
      );
    }

    await Subject.findByIdAndDelete(request.params.id);
    return response.status(204).send();
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getAllSubjects,
  getSubjectById,
  createSubject,
  updateSubject,
  deleteSubject,
};
