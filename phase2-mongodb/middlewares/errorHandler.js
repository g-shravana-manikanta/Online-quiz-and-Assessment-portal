// Module Owner: K Umesh
// Central 404 and error handler for MongoDB/Mongoose using fs.promises async logging.

const { appendLog } = require("./logger");
const { sendError } = require("../utils/helpers");

const notFoundHandler = (request, response) => {
  const pathOnly = request.originalUrl.split("?")[0];
  appendLog("errors.log", {
    timestamp: new Date().toISOString(),
    method: request.method,
    path: pathOnly,
    statusCode: 404,
    code: "NOT_FOUND",
    message: `Route not found: ${request.method} ${pathOnly}`,
    userId: request.user ? request.user.id : null,
    userRole: request.user ? request.user.role : null,
  });

  return sendError(response, 404, "NOT_FOUND", `Route not found: ${request.method} ${pathOnly}`);
};

const errorHandler = async (error, request, response, next) => {
  let statusCode = error.statusCode || 500;
  let code = error.errorCode || "INTERNAL_SERVER_ERROR";
  let message = statusCode < 500 ? error.message : "Internal server error.";

  if (error.type === "entity.parse.failed") {
    statusCode = 400;
    code = "INVALID_JSON";
    message = "Request body contains invalid JSON.";
  } else if (error.code === 11000) {
    const duplicateFields = error.keyPattern ? Object.keys(error.keyPattern).join(", ") : "field";
    statusCode = 409;
    code = "CONFLICT";
    message = `A record with the same value for ${duplicateFields} already exists.`;
  } else if (error.name === "CastError") {
    statusCode = 400;
    code = "INVALID_ID";
    message = `Invalid identifier for field '${error.path}'.`;
  } else if (error.name === "ValidationError") {
    statusCode = 400;
    code = "VALIDATION_ERROR";
    message = Object.values(error.errors)
      .map((item) => item.message)
      .join(" ");
  }

  const logEntry = {
    timestamp: new Date().toISOString(),
    method: request.method,
    path: request.originalUrl ? request.originalUrl.split("?")[0] : "",
    statusCode,
    code,
    message: error.message,
    userId: request.user ? request.user.id : null,
    userRole: request.user ? request.user.role : null,
  };
  if (statusCode >= 500) {
    logEntry.stack = error.stack;
  }

  await appendLog("errors.log", logEntry);

  if (response.headersSent) {
    return next(error);
  }

  return sendError(response, statusCode, code, message);
};

module.exports = {
  notFoundHandler,
  errorHandler,
};
