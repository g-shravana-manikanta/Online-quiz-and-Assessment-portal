// Validates MongoDB ObjectId route parameters.

const { isValidObjectId } = require("../utils/validators");
const { sendError } = require("../utils/helpers");

const validateId = (paramName = "id") => {
  return (request, response, next) => {
    if (!isValidObjectId(request.params[paramName])) {
      return sendError(
        response,
        400,
        "INVALID_ID",
        `Parameter '${paramName}' must be a valid MongoDB ObjectId.`
      );
    }
    return next();
  };
};

module.exports = {
  validateId,
};
