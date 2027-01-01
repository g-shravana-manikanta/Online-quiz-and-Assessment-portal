// Module Owner: K Umesh
// Module 10 style: middlewares/authenticateToken.js

const jwt = require("jsonwebtoken");
const User = require("../models/User");
const { sendError } = require("../utils/helpers");

const authenticateToken = async (request, response, next) => {
  try {
    const authHeader = request.header("Authorization");
    if (!authHeader || !authHeader.startsWith("Bearer ")) {
      return sendError(response, 401, "UNAUTHORIZED", "Access Denied: No Token Provided.");
    }

    const token = authHeader.split(" ")[1];
    if (!token) {
      return sendError(response, 401, "UNAUTHORIZED", "Access Denied: No Token Provided.");
    }

    let payload;
    try {
      payload = jwt.verify(token, process.env.JWT_SECRET);
    } catch (jwtError) {
      if (jwtError.name === "TokenExpiredError") {
        return sendError(response, 401, "TOKEN_EXPIRED", "Token Expired.");
      }
      return sendError(response, 401, "INVALID_TOKEN", "Invalid Token.");
    }

    const user = await User.findById(payload.userId);
    if (!user || !user.isActive) {
      return sendError(response, 401, "UNAUTHORIZED", "User account is unavailable or inactive.");
    }

    request.user = {
      id: String(user._id),
      name: user.name,
      email: user.email,
      role: user.role,
    };

    return next();
  } catch (error) {
    return next(error);
  }
};

module.exports = {
  authenticateToken,
};
