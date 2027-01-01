// Module Owner: K Umesh
// Module 10 style: middlewares/roleAuthorization.js
// Usage on route: authorizeRoles(["admin", "instructor"])

const { sendError } = require("../utils/helpers");

const authorizeRoles = (allowedRoles) => {
  return (request, response, next) => {
    if (!request.user) {
      return sendError(response, 401, "UNAUTHORIZED", "Unauthorized: No user information found.");
    }

    if (!allowedRoles.includes(request.user.role)) {
      return sendError(response, 403, "FORBIDDEN", "Forbidden: You do not have the required role.");
    }

    return next();
  };
};

module.exports = {
  authorizeRoles,
};
