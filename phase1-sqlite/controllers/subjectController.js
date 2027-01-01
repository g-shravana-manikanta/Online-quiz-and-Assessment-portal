// Module Owner: Diviti Bharadwaj
// Subjects CRUD using parameterized SQLite queries.

const { getDb } = require("../config/database");
const { isNonEmptyString, parsePositiveInt } = require("../utils/validators");
const { sendError, isOwnerOrAdmin } = require("../utils/helpers");

const formatSubject = (row) => ({
  id: row.id,
  name: row.name,
  code: row.code,
  description: row.description,
  createdBy: row.created_by,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const getAllSubjects = async (request, response, next) => {
  try {
    const page = parsePositiveInt(request.query.page, 1);
    const limit = parsePositiveInt(request.query.limit, 20);
    const search = request.query.search ? String(request.query.search).trim() : "";

    if (page === null || limit === null || limit > 100) {
      return sendError(response, 400, "VALIDATION_ERROR", "page must be >= 1 and limit between 1 and 100.");
    }

    const conditions = [];
    const params = [];

    if (search) {
      const pattern = `%${search.toLowerCase()}%`;
      conditions.push("(LOWER(name) LIKE ? OR LOWER(code) LIKE ? OR LOWER(description) LIKE ?)");
      params.push(pattern, pattern, pattern);
    }

    const whereSql = conditions.length > 0 ? `WHERE ${conditions.join(" AND ")}` : "";
    const offset = (page - 1) * limit;
    const db = getDb();

    const countRow = await db.get(`SELECT COUNT(*) AS total FROM subjects ${whereSql}`, params);
    const rows = await db.all(
      `SELECT * FROM subjects ${whereSql} ORDER BY name ASC LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    return response.status(200).json({
      success: true,
      message: "Subjects fetched successfully.",
      data: rows.map(formatSubject),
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

const getSubjectById = async (request, response, next) => {
  try {
    const db = getDb();
    const row = await db.get("SELECT * FROM subjects WHERE id = ?", [request.params.id]);
    if (!row) {
      return sendError(response, 404, "SUBJECT_NOT_FOUND", "Subject not found.");
    }

    return response.status(200).json({
      success: true,
      message: "Subject fetched successfully.",
      data: formatSubject(row),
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

    const db = getDb();
    const now = new Date().toISOString();
    const result = await db.run(
      `INSERT INTO subjects (name, code, description, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [name.trim(), code.trim().toUpperCase(), description.trim(), request.user.id, now, now]
    );

    const created = await db.get("SELECT * FROM subjects WHERE id = ?", [result.lastID]);
    return response.status(201).json({
      success: true,
      message: "Subject created successfully.",
      data: formatSubject(created),
    });
  } catch (error) {
    return next(error);
  }
};

const updateSubject = async (request, response, next) => {
  try {
    const db = getDb();
    const existing = await db.get("SELECT * FROM subjects WHERE id = ?", [request.params.id]);
    if (!existing) {
      return sendError(response, 404, "SUBJECT_NOT_FOUND", "Subject not found.");
    }
    if (!isOwnerOrAdmin(request.user, existing.created_by)) {
      return sendError(response, 403, "FORBIDDEN", "You can only update subjects you created.");
    }

    const { name, code, description } = request.body || {};
    const fields = [];
    const params = [];

    if (name !== undefined) {
      if (!isNonEmptyString(name, 2)) {
        return sendError(response, 400, "VALIDATION_ERROR", "Subject name must be at least 2 characters.");
      }
      fields.push("name = ?");
      params.push(name.trim());
    }
    if (code !== undefined) {
      if (!isNonEmptyString(code, 2)) {
        return sendError(response, 400, "VALIDATION_ERROR", "Subject code must be at least 2 characters.");
      }
      fields.push("code = ?");
      params.push(code.trim().toUpperCase());
    }
    if (description !== undefined) {
      if (typeof description !== "string") {
        return sendError(response, 400, "VALIDATION_ERROR", "description must be a string.");
      }
      fields.push("description = ?");
      params.push(description.trim());
    }

    if (fields.length > 0) {
      fields.push("updated_at = ?");
      params.push(new Date().toISOString(), request.params.id);
      await db.run(`UPDATE subjects SET ${fields.join(", ")} WHERE id = ?`, params);
    }

    const updated = await db.get("SELECT * FROM subjects WHERE id = ?", [request.params.id]);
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
    const db = getDb();
    const existing = await db.get("SELECT * FROM subjects WHERE id = ?", [request.params.id]);
    if (!existing) {
      return sendError(response, 404, "SUBJECT_NOT_FOUND", "Subject not found.");
    }
    if (!isOwnerOrAdmin(request.user, existing.created_by)) {
      return sendError(response, 403, "FORBIDDEN", "You can only delete subjects you created.");
    }

    await db.run("DELETE FROM subjects WHERE id = ?", [request.params.id]);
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
