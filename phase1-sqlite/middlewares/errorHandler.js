// Module Owner: K Umesh
// Central 404 and error handler using fs.promises async logging.
// Never sends stack traces or secrets to the client.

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
  } else if (typeof error.code === "string" && error.code.startsWith("SQLITE_CONSTRAINT")) {
    if (error.message && error.message.includes("UNIQUE")) {
      statusCode = 409;
      code = "CONFLICT";
      message = "A record with the same unique value already exists.";
    } else if (error.message && error.message.includes("FOREIGN KEY")) {
      statusCode = 409;
      code = "FOREIGN_KEY_CONFLICT";
      message = "Operation violates a related record constraint.";
    } else {
      statusCode = 400;
      code = "CONSTRAINT_ERROR";
      message = "Database constraint validation failed.";
    }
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
