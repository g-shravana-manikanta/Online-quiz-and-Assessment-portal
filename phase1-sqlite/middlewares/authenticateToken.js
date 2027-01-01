// Module Owner: K Umesh
// Module 5 & 10 style: middlewares/authenticateToken.js
// Verifies Bearer JWT token and attaches request.user.

const jwt = require("jsonwebtoken");
const { getDb } = require("../config/database");
const { sendError } = require("../utils/helpers");

const authenticateToken = async (request, response, next) => {
  try {
    const authHeader = request.headers.authorization;
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return sendError(response, 401, "UNAUTHORIZED", "Access Denied: No Token Provided.");
    }

    const jwtToken = authHeader.split(" ")[1];
    if (!jwtToken) {
      return sendError(response, 401, "UNAUTHORIZED", "Access Denied: No Token Provided.");
    }

    let payload;
    try {
      payload = jwt.verify(jwtToken, process.env.JWT_SECRET);
    } catch (jwtError) {
      if (jwtError.name === "TokenExpiredError") {
        return sendError(response, 401, "TOKEN_EXPIRED", "Token Expired.");
      }
      return sendError(response, 401, "INVALID_TOKEN", "Invalid JWT Token.");
    }

    const db = getDb();
    const userRow = await db.get(
      "SELECT id, name, email, role, is_active FROM users WHERE id = ?",
      [payload.userId]
    );

    if (!userRow || userRow.is_active !== 1) {
      return sendError(response, 401, "UNAUTHORIZED", "User account is unavailable or inactive.");
    }

    request.user = {
      id: userRow.id,
      name: userRow.name,
      email: userRow.email,
      role: userRow.role,
    };

    return next();
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  authenticateToken,
};
