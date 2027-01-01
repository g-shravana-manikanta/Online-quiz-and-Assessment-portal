// Online Quiz and Assessment Platform - Phase 1 (SQLite, Modules 1-7 style)
// Entry point matching the NxtWave course pattern: Express, dotenv, middlewares, routers.

const express = require("express");
const dotEnv = require("dotenv");
dotEnv.config();

const { validateEnv } = require("./config/env");
const { connectDatabase, closeDatabase } = require("./config/database");
const { logger } = require("./middlewares/logger");
const { notFoundHandler, errorHandler } = require("./middlewares/errorHandler");
const { finalizeExpiredAttempts } = require("./controllers/attemptController");

const authRoutes = require("./routes/authRoutes");
const userRoutes = require("./routes/userRoutes");
const subjectRoutes = require("./routes/subjectRoutes");
const questionRoutes = require("./routes/questionRoutes");
const quizRoutes = require("./routes/quizRoutes");
const attemptRoutes = require("./routes/attemptRoutes");
const resultRoutes = require("./routes/resultRoutes");

const app = express();

// Allow cross-origin requests from configured frontend URL(s) when deployed separately.
app.use((request, response, next) => {
  const origin = request.headers.origin;
  const configured = (process.env.FRONTEND_URL || "")
    .split(",")
    .map((url) => url.trim().replace(/\/+$/, ""))
    .filter(Boolean);
  const normalizedOrigin = origin ? origin.replace(/\/+$/, "") : "";

  const isLocalDev =
    process.env.NODE_ENV !== "production" &&
    /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(normalizedOrigin);

  if (
    origin &&
    (configured.includes("*") || configured.includes(normalizedOrigin) || isLocalDev)
  ) {
    response.setHeader("Access-Control-Allow-Origin", origin);
    response.setHeader("Vary", "Origin");
    response.setHeader("Access-Control-Allow-Methods", "GET,POST,PUT,PATCH,DELETE,OPTIONS");
    response.setHeader("Access-Control-Allow-Headers", "Content-Type,Authorization");
    response.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
  }

  if (request.method === "OPTIONS") {
    return response.sendStatus(204);
  }
  return next();
});

// Parse JSON request bodies only (text/csv stays as a readable stream for import).
app.use(express.json({ limit: "1mb" }));
app.use(logger);

app.get("/health", (request, response) => {
  return response.status(200).json({
    success: true,
    message: "Online Quiz and Assessment Platform API is running.",
    data: {
      phase: "phase1-sqlite",
      database: "sqlite",
      status: "ok",
    },
  });
});

app.use("/api/auth", authRoutes);
app.use("/api/users", userRoutes);
app.use("/api/subjects", subjectRoutes);
app.use("/api/questions", questionRoutes);
app.use("/api/quizzes", quizRoutes);
app.use("/api/attempts", attemptRoutes);
app.use("/api/results", resultRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

const initializeDBAndServer = async () => {
  try {
    const config = validateEnv();
    await connectDatabase();
    await finalizeExpiredAttempts();

    // Periodically auto-end expired attempts so status flips to timed_out without waiting for submit.
    const expiryTimer = setInterval(() => {
      finalizeExpiredAttempts().catch((error) => {
        console.error("Expiry sweep error:", error.message);
      });
    }, 5000);
    expiryTimer.unref();

    const server = app.listen(config.port, () => {
      console.log(`Server started and running at http://localhost:${config.port}`);
    });

    const shutdown = async () => {
      clearInterval(expiryTimer);
      server.close(async () => {
        await closeDatabase();
        process.exit(0);
      });
    };
    process.on("SIGINT", shutdown);
    process.on("SIGTERM", shutdown);
  } catch (error) {
    console.error("Startup failed:", error.message);
    process.exit(1);
  }
};

if (require.main === module) {
  initializeDBAndServer();
}

module.exports = app;
