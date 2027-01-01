// Module Owner: K Umesh
// Validates required environment variables from process.env at startup (Modules 8-10 style: MONGODB_URL).
// Never prints or hardcodes database credentials or JWT secrets.

const path = require("path");

const validateEnv = () => {
  const requiredNames = ["PORT", "JWT_SECRET", "JWT_EXPIRES_IN", "MONGODB_URL"];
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

  const mongoUrl = String(process.env.MONGODB_URL).trim();
  if (!mongoUrl.startsWith("mongodb://") && !mongoUrl.startsWith("mongodb+srv://")) {
    throw new Error("MONGODB_URL must start with mongodb:// or mongodb+srv://.");
  }

  const logDirRaw = process.env.LOG_DIR ? String(process.env.LOG_DIR).trim() : "logs";
  const logDir = path.isAbsolute(logDirRaw)
    ? logDirRaw
    : path.resolve(process.cwd(), logDirRaw);

  return {
    nodeEnv: process.env.NODE_ENV ? String(process.env.NODE_ENV).trim() : "development",
    port,
    jwtSecret: String(process.env.JWT_SECRET),
    jwtExpiresIn: String(process.env.JWT_EXPIRES_IN).trim(),
    mongoUrl,
    logDir,
  };
};

module.exports = {
  validateEnv,
};
