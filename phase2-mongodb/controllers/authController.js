// Module Owner: K Umesh
// Module 8-10 style: direct Mongoose queries on User model inside authController.

const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { isNonEmptyString, isValidEmail } = require("../utils/validators");
const { sendError } = require("../utils/helpers");

const formatUser = (doc) => ({
  id: String(doc._id),
  name: doc.name,
  email: doc.email,
  role: doc.role,
  isActive: Boolean(doc.isActive),
  createdAt: doc.createdAt instanceof Date ? doc.createdAt.toISOString() : doc.createdAt,
  updatedAt: doc.updatedAt instanceof Date ? doc.updatedAt.toISOString() : doc.updatedAt,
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

    const normalizedEmail = email.trim().toLowerCase();
    const existingUser = await User.findOne({ email: normalizedEmail });
    if (existingUser) {
      return sendError(response, 409, "EMAIL_EXISTS", "User already exists with this email.");
    }

    const hashedPassword = await bcrypt.hash(password, 10);
    const newUser = new User({
      name: name.trim(),
      email: normalizedEmail,
      passwordHash: hashedPassword,
      role: "student",
      isActive: true,
    });
    const savedUser = await newUser.save();

    const user = formatUser(savedUser);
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

    const userDoc = await User.findOne({ email: email.trim().toLowerCase() }).select(
      "+passwordHash"
    );
    if (!userDoc || !userDoc.isActive) {
      return sendError(response, 401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    const isPasswordValid = await bcrypt.compare(password, userDoc.passwordHash);
    if (!isPasswordValid) {
      return sendError(response, 401, "INVALID_CREDENTIALS", "Invalid email or password.");
    }

    const user = formatUser(userDoc);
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
    const userDoc = await User.findById(request.user.id);
    if (!userDoc) {
      return sendError(response, 404, "USER_NOT_FOUND", "User not found.");
    }

    return response.status(200).json({
      success: true,
      message: "Profile fetched successfully.",
      data: formatUser(userDoc),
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
