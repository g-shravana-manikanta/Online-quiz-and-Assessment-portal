// Module Owner: K Umesh
// Module 5 & 6 style: async logger middleware using fs.promises (never logs secrets or tokens).

const fs = require("fs");
const path = require("path");
const { validateEnv } = require("../config/env");

const appendLog = async (fileName, logEntry) => {
  try {
    const config = validateEnv();
    await fs.promises.mkdir(config.logDir, { recursive: true });
    const filePath = path.join(config.logDir, fileName);
    await fs.promises.appendFile(filePath, `${JSON.stringify(logEntry)}\n`, "utf8");
  } catch (ioError) {
    console.error("Log write error:", ioError.message);
  }
};

const logger = (request, response, next) => {
  const startTime = Date.now();

  response.on("finish", () => {
    const entry = {
      timestamp: new Date().toISOString(),
      method: request.method,
      path: request.originalUrl.split("?")[0],
      statusCode: response.statusCode,
      durationMs: Date.now() - startTime,
      userId: request.user ? request.user.id : null,
      userRole: request.user ? request.user.role : null,
    };

    if (process.env.NODE_ENV !== "test") {
      console.log(
        `[${entry.timestamp}] ${entry.method} ${entry.path} ${entry.statusCode} ${entry.durationMs}ms`
      );
    }

    appendLog("requests.log", entry);
  });

  next();
};

module.exports = {
  logger,
  appendLog,
};
