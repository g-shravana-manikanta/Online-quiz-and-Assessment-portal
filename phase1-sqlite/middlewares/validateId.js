// Validates positive integer route params for SQLite tables.

const { sendError } = require("../utils/helpers");

const validateId = (paramName = "id") => {
  return (request, response, next) => {
    const value = Number(request.params[paramName]);
    if (!Number.isInteger(value) || value < 1) {
      return sendError(response, 400, "INVALID_ID", `Parameter '${paramName}' must be a positive integer.`);
    }
    request.params[paramName] = value;
    return next();
  };
};

module.exports = {
  validateId,
};
