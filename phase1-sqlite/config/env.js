// Module Owner: K Umesh
// Validates required environment variables from process.env at startup.
// Never prints or hardcodes secret values.

const path = require("path");

const validateEnv = () => {
  const requiredNames = ["PORT", "JWT_SECRET", "JWT_EXPIRES_IN", "SQLITE_DB_PATH"];
  const missingNames = requiredNames.filter(
    (name) => !process.env[name] || String(process.env[name]).trim() === ""
  );

  if (missingNames.length > 0) {
    throw new Error(`Missing required environment variables: ${missingNames.join(", ")}`);
  }

  const port = Number(process.env.PORT);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error("PORT must be an integer between 1 and 65535.");
  }

  if (String(process.env.JWT_SECRET).length < 32) {
    throw new Error("JWT_SECRET must be at least 32 characters long.");
  }

  const dbPathRaw = String(process.env.SQLITE_DB_PATH).trim();
  const dbPath = path.isAbsolute(dbPathRaw)
    ? dbPathRaw
    : path.resolve(process.cwd(), dbPathRaw);

  const logDirRaw = process.env.LOG_DIR ? String(process.env.LOG_DIR).trim() : "logs";
  const logDir = path.isAbsolute(logDirRaw)
    ? logDirRaw
    : path.resolve(process.cwd(), logDirRaw);

  return {
    nodeEnv: process.env.NODE_ENV ? String(process.env.NODE_ENV).trim() : "development",
    port,
    jwtSecret: String(process.env.JWT_SECRET),
    jwtExpiresIn: String(process.env.JWT_EXPIRES_IN).trim(),
    dbPath,
    logDir,
  };
};

module.exports = {
  validateEnv,
};
