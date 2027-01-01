// Module Owner: K Umesh
// Module 4 & 10 style: registerUser, loginUser, getMyProfile using bcrypt & jsonwebtoken.

const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const { getDb } = require("../config/database");
const { isNonEmptyString, isValidEmail } = require("../utils/validators");
const { sendError } = require("../utils/helpers");

const formatUser = (row) => ({
  id: row.id,
  name: row.name,
  email: row.email,
  role: row.role,
  isActive: row.is_active === 1,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const generateToken = (user) => {
  return jwt.sign(
    { userId: user.id, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN }
  );
};

const registerUser = async (request, response, next) => {
  try {
    const { name, email, password, role } = request.body || {};

    // Public registration must not grant admin or instructor privileges.
    if (role !== undefined && role !== "student") {
      return sendError(response, 403, "PRIVILEGED_ROLE_FORBIDDEN", "Public registration only creates student accounts.");
    }

    if (!isNonEmptyString(name, 2)) {
      return sendError(response, 400, "VALIDATION_ERROR", "Name must be at least 2 characters long.");
    }
    if (!isValidEmail(email)) {
      return sendError(response, 400, "VALIDATION_ERROR", "A valid email address is required.");
    }
    if (!isNonEmptyString(password, 8)) {
      return sendError(response, 400, "VALIDATION_ERROR", "Password must be at least 8 characters long.");
    }

    const db = getDb();
    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await db.get(
      "SELECT id FROM users WHERE email = ? COLLATE NOCASE",
      [normalizedEmail]
    );

    if (existingUser) {
      return sendError(response, 409, "EMAIL_EXISTS", "User already exists with this email.");
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const now = new Date().toISOString();
    const insertResult = await db.run(
      `INSERT INTO users (name, email, password_hash, role, is_active, created_at, updated_at)
       VALUES (?, ?, ?, 'student', 1, ?, ?)`,
      [name.trim(), normalizedEmail, hashedPassword, now, now]
    );

    const createdRow = await db.get("SELECT * FROM users WHERE id = ?", [insertResult.lastID]);
    const user = formatUser(createdRow);
    const token = generateToken(user);

    return response.status(201).json({
      success: true,
      message: "Student registered successfully.",
      data: { user, token },
    });
  } catch (error) {
    return next(error);
  }
};

const loginUser = async (request, response, next) => {
  try {
    const { email, password } = request.body || {};

    if (!isValidEmail(email) || !isNonEmptyString(password, 1)) {
      return sendError(response, 400, "VALIDATION_ERROR", "Email and password are required.");
    }

    const db = getDb();
    const userRow = await db.get(
      "SELECT * FROM users WHERE email = ? COLLATE NOCASE",
      [email.trim().toLowerCase()]
    );

    if (!userRow || userRow.is_active !== 1) {
      return sendError(response, 401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    const isPasswordMatched = await bcrypt.compare(password, userRow.password_hash);
    if (!isPasswordMatched) {
      return sendError(response, 401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    const user = formatUser(userRow);
    const token = generateToken(user);

    return response.status(200).json({
      success: true,
      message: "Login successful.",
      data: { user, token },
    });
  } catch (error) {
    return next(error);
  }
};

const getMyProfile = async (request, response, next) => {
  try {
    const db = getDb();
    const userRow = await db.get("SELECT * FROM users WHERE id = ?", [request.user.id]);
    if (!userRow) {
      return sendError(response, 404, "USER_NOT_FOUND", "User not found.");
    }

    return response.status(200).json({
      success: true,
      message: "Profile fetched successfully.",
      data: formatUser(userRow),
    });
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  registerUser,
  loginUser,
  getMyProfile,
  formatUser,
};
