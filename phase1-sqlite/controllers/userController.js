// Module Owner: K Umesh
// Users CRUD (admin manages roles/accounts; users can view/update own profile except role/status).

const bcrypt = require("bcrypt");
const { getDb } = require("../config/database");
const { formatUser } = require("./authController");
const { sendError, isOwnerOrAdmin } = require("../utils/helpers");
const {
  VALID_ROLES,
  isNonEmptyString,
  isValidEmail,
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

    const conditions = [];
    const params = [];

    if (role) {
      conditions.push("role = ?");
      params.push(role);
    }
    if (search && String(search).trim() !== "") {
      const pattern = `%${String(search).trim().toLowerCase()}%`;
      conditions.push("(LOWER(name) LIKE ? OR LOWER(email) LIKE ?)");
      params.push(pattern, pattern);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const offset = (page - 1) * limit;
    const db = getDb();

    const countRow = await db.get(`SELECT COUNT(*) AS total FROM users ${whereSql}`, params);
    const rows = await db.all(
      `SELECT * FROM users ${whereSql} ORDER BY id ASC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return response.status(200).json({
      success: true,
      message: "Users fetched successfully.",
      data: rows.map(formatUser),
      meta: {
        page,
        limit,
        total: countRow.total,
        totalPages: Math.ceil(countRow.total / limit) || 1,
      },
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

    const db = getDb();
    const userRow = await db.get("SELECT * FROM users WHERE id = ?", [targetId]);
    if (!userRow) {
      return sendError(response, 404, "USER_NOT_FOUND", "User not found.");
    }

    return response.status(200).json({
      success: true,
      message: "User fetched successfully.",
      data: formatUser(userRow),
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

    const db = getDb();
    const normalizedEmail = email.trim().toLowerCase();
    const existing = await db.get(
      "SELECT id FROM users WHERE email = ? COLLATE NOCASE",
      [normalizedEmail]
    );
    if (existing) {
      return sendError(response, 409, "EMAIL_EXISTS", "An account with this email already exists.");
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const now = new Date().toISOString();
    const result = await db.run(
      `INSERT INTO users (name, email, password_hash, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, ?, 1, ?, ?)`,
      [name.trim(), normalizedEmail, hashedPassword, role, now, now]
    );

    const created = await db.get("SELECT * FROM users WHERE id = ?", [result.lastID]);
    return response.status(201).json({
      success: true,
      message: "User created successfully.",
      data: formatUser(created),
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

    const db = getDb();
    const existing = await db.get("SELECT * FROM users WHERE id = ?", [targetId]);
    if (!existing) {
      return sendError(response, 404, "USER_NOT_FOUND", "User not found.");
    }

    const { name, email, password, role, isActive } = request.body || {};
    if (!isAdmin && (role !== undefined || isActive !== undefined)) {
      return sendError(response, 403, "FORBIDDEN", "Only administrators can change role or account status.");
    }

    const fields = [];
    const params = [];

    if (name !== undefined) {
      if (!isNonEmptyString(name, 2)) {
        return sendError(response, 400, "VALIDATION_ERROR", "Name must be at least 2 characters long.");
      }
      fields.push("name = ?");
      params.push(name.trim());
    }

    if (email !== undefined) {
      if (!isValidEmail(email)) {
        return sendError(response, 400, "VALIDATION_ERROR", "A valid email address is required.");
      }
      const normalizedEmail = email.trim().toLowerCase();
      const conflict = await db.get(
        "SELECT id FROM users WHERE email = ? COLLATE NOCASE AND id != ?",
        [normalizedEmail, targetId]
      );
      if (conflict) {
        return sendError(response, 409, "EMAIL_EXISTS", "Another user already uses this email.");
      }
      fields.push("email = ?");
      params.push(normalizedEmail);
    }

    if (password !== undefined) {
      if (!isNonEmptyString(password, 8)) {
        return sendError(response, 400, "VALIDATION_ERROR", "Password must be at least 8 characters long.");
      }
      const hashedPassword = await bcrypt.hash(password, 10);
      fields.push("password_hash = ?");
      params.push(hashedPassword);
    }

    if (role !== undefined) {
      if (!VALID_ROLES.includes(role)) {
        return sendError(response, 400, "VALIDATION_ERROR", "role must be admin, instructor, or student.");
      }
      fields.push("role = ?");
      params.push(role);
    }

    if (isActive !== undefined) {
      if (typeof isActive !== "boolean") {
        return sendError(response, 400, "VALIDATION_ERROR", "isActive must be a boolean.");
      }
      if (isSelf && !isActive) {
        return sendError(response, 409, "CANNOT_DEACTIVATE_SELF", "You cannot deactivate your own account.");
      }
      fields.push("is_active = ?");
      params.push(isActive ? 1 : 0);
    }

    if (fields.length > 0) {
      fields.push("updated_at = ?");
      params.push(new Date().toISOString(), targetId);
      await db.run(`UPDATE users SET ${fields.join(", ")} WHERE id = ?`, params);
    }

    const updated = await db.get("SELECT * FROM users WHERE id = ?", [targetId]);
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

    const db = getDb();
    const existing = await db.get("SELECT id FROM users WHERE id = ?", [targetId]);
    if (!existing) {
      return sendError(response, 404, "USER_NOT_FOUND", "User not found.");
    }

    await db.run("DELETE FROM users WHERE id = ?", [targetId]);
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
