// Module Owner: K Umesh
// Module 9 style: User CRUD using User.find(), findById(), save(), findByIdAndUpdate(), findByIdAndDelete().

const bcrypt = require("bcrypt");
const User = require("../models/User");
const Question = require("../models/Question");
const Quiz = require("../models/Quiz");
const Attempt = require("../models/Attempt");
const { formatUser } = require("./authController");
const { sendError, isOwnerOrAdmin } = require("../utils/helpers");
const {
  VALID_ROLES,
  isNonEmptyString,
  isValidEmail,
  escapeRegex,
  parsePositiveInt,
} = require("../utils/validators");

const getAllUsers = async (request, response, next) => {
  try {
    const { role, search } = request.query;
    const page = parsePositiveInt(request.query.page, 1);
    const limit = parsePositiveInt(request.query.limit, 10);

    if (page === null || limit === null || limit > 100) {
      return sendError(response, 400, "VALIDATION_ERROR", "page must be >= 1 and limit between 1 and 100.");
    }
    if (role && !VALID_ROLES.includes(role)) {
      return sendError(response, 400, "VALIDATION_ERROR", "Invalid role filter.");
    }

    const filter = {};
    if (role) {
      filter.role = role;
    }
    if (search && String(search).trim() !== "") {
      const regex = new RegExp(escapeRegex(String(search).trim()), "i");
      filter.$or = [{ name: regex }, { email: regex }];
    }

    const skip = (page - 1) * limit;
    const total = await User.countDocuments(filter);
    const docs = await User.find(filter).sort({ createdAt: 1 }).skip(skip).limit(limit);

    return response.status(200).json({
      success: true,
      message: "Users fetched successfully.",
      data: docs.map(formatUser),
      meta: { page, limit, total, totalPages: Math.ceil(total / limit) || 1 },
    });
  } catch (error) {
    return next(error);
  }
};

const getUserById = async (request, response, next) => {
  try {
    const targetId = request.params.id;
    if (!isOwnerOrAdmin(request.user, targetId)) {
      return sendError(response, 403, "FORBIDDEN", "You can only view your own profile.");
    }

    const userDoc = await User.findById(targetId);
    if (!userDoc) {
      return sendError(response, 404, "USER_NOT_FOUND", "User not found.");
    }

    return response.status(200).json({
      success: true,
      message: "User fetched successfully.",
      data: formatUser(userDoc),
    });
  } catch (error) {
    return next(error);
  }
};

const createUser = async (request, response, next) => {
  try {
    const { name, email, password, role } = request.body || {};

    if (!isNonEmptyString(name, 2)) {
      return sendError(response, 400, "VALIDATION_ERROR", "Name must be at least 2 characters long.");
    }
    if (!isValidEmail(email)) {
      return sendError(response, 400, "VALIDATION_ERROR", "A valid email address is required.");
    }
    if (!isNonEmptyString(password, 8)) {
      return sendError(response, 400, "VALIDATION_ERROR", "Password must be at least 8 characters long.");
    }
    if (!VALID_ROLES.includes(role)) {
      return sendError(response, 400, "VALIDATION_ERROR", "role must be admin, instructor, or student.");
    }

    const normalizedEmail = email.trim().toLowerCase();
    const existing = await User.findOne({ email: normalizedEmail });
    if (existing) {
      return sendError(response, 409, "EMAIL_EXISTS", "An account with this email already exists.");
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const saved = await new User({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash: hashedPassword,
      role,
      isActive: true,
    }).save();

    return response.status(201).json({
      success: true,
      message: "User created successfully.",
      data: formatUser(saved),
    });
  } catch (error) {
    return next(error);
  }
};

const updateUser = async (request, response, next) => {
  try {
    const targetId = request.params.id;
    const isAdmin = request.user.role === "admin";
    const isSelf = request.user.id === targetId;

    if (!isOwnerOrAdmin(request.user, targetId)) {
      return sendError(response, 403, "FORBIDDEN", "You are not allowed to update this user.");
    }

    const existing = await User.findById(targetId);
    if (!existing) {
      return sendError(response, 404, "USER_NOT_FOUND", "User not found.");
    }

    const { name, email, password, role, isActive } = request.body || {};
    if (!isAdmin && (role !== undefined || isActive !== undefined)) {
      return sendError(response, 403, "FORBIDDEN", "Only administrators can change role or account status.");
    }

    const updates = {};
    if (name !== undefined) {
      if (!isNonEmptyString(name, 2)) {
        return sendError(response, 400, "VALIDATION_ERROR", "Name must be at least 2 characters long.");
      }
      updates.name = name.trim();
    }
    if (email !== undefined) {
      if (!isValidEmail(email)) {
        return sendError(response, 400, "VALIDATION_ERROR", "A valid email address is required.");
      }
      const normalizedEmail = email.trim().toLowerCase();
      const conflict = await User.findOne({ email: normalizedEmail, _id: { $ne: targetId } });
      if (conflict) {
        return sendError(response, 409, "EMAIL_EXISTS", "Another user already uses this email.");
      }
      updates.email = normalizedEmail;
    }
    if (password !== undefined) {
      if (!isNonEmptyString(password, 8)) {
        return sendError(response, 400, "VALIDATION_ERROR", "Password must be at least 8 characters long.");
      }
      updates.passwordHash = await bcrypt.hash(password, 10);
    }
    if (role !== undefined) {
      if (!VALID_ROLES.includes(role)) {
        return sendError(response, 400, "VALIDATION_ERROR", "role must be admin, instructor, or student.");
      }
      updates.role = role;
    }
    if (isActive !== undefined) {
      if (typeof isActive !== "boolean") {
        return sendError(response, 400, "VALIDATION_ERROR", "isActive must be a boolean.");
      }
      if (isSelf && !isActive) {
        return sendError(response, 409, "CANNOT_DEACTIVATE_SELF", "You cannot deactivate your own account.");
      }
      updates.isActive = isActive;
    }

    const updated = await User.findByIdAndUpdate(
      targetId,
      { $set: updates },
      { new: true, runValidators: true }
    );

    return response.status(200).json({
      success: true,
      message: "User updated successfully.",
      data: formatUser(updated),
    });
  } catch (error) {
    return next(error);
  }
};

const deleteUser = async (request, response, next) => {
  try {
    const targetId = request.params.id;
    if (request.user.id === targetId) {
      return sendError(response, 409, "CANNOT_DELETE_SELF", "Administrators cannot delete their own account.");
    }

    const existing = await User.findById(targetId);
    if (!existing) {
      return sendError(response, 404, "USER_NOT_FOUND", "User not found.");
    }

    const [qCount, qzCount, aCount] = await Promise.all([
      Question.countDocuments({ createdBy: targetId }),
      Quiz.countDocuments({ createdBy: targetId }),
      Attempt.countDocuments({ studentId: targetId }),
    ]);
    if (qCount > 0 || qzCount > 0 || aCount > 0) {
      return sendError(
        response,
        409,
        "FOREIGN_KEY_CONFLICT",
        "Cannot delete user with existing questions, quizzes, or attempts."
      );
    }

    await User.findByIdAndDelete(targetId);
    return response.status(204).send();
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
};
