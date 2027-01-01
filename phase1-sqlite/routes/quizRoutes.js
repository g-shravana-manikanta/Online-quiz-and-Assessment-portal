// Module Owner: Gudivari Reddy Chathurya
// Also mounts attempt-start (Gurram Shravana Manikanta) and report/export (Kadiyala Sama Kruthika).
const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middlewares/authenticateToken");
const { authorizeRoles } = require("../middlewares/roleAuthorization");
const { validateId } = require("../middlewares/validateId");
const {
  getAllQuizzes,
  getQuizById,
  createQuiz,
  updateQuiz,
  replaceQuizQuestions,
  publishQuiz,
  unpublishQuiz,
  getQuizVersions,
  deleteQuiz,
} = require("../controllers/quizController");
const { startAttempt } = require("../controllers/attemptController");
const { getQuizReport, exportQuizResultsCsv } = require("../controllers/resultController");

router.get("/", authenticateToken, getAllQuizzes);
router.post("/", authenticateToken, authorizeRoles(["admin", "instructor"]), createQuiz);
router.get("/:id", authenticateToken, validateId("id"), getQuizById);
router.patch(
  "/:id",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  validateId("id"),
  updateQuiz
);
router.put(
  "/:id/questions",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  validateId("id"),
  replaceQuizQuestions
);
router.post(
  "/:id/publish",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  validateId("id"),
  publishQuiz
);
router.post(
  "/:id/unpublish",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  validateId("id"),
  unpublishQuiz
);
router.get(
  "/:id/versions",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  validateId("id"),
  getQuizVersions
);
router.delete(
  "/:id",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  validateId("id"),
  deleteQuiz
);

router.post(
  "/:quizId/attempts",
  authenticateToken,
  authorizeRoles(["student"]),
  validateId("quizId"),
  startAttempt
);
router.get(
  "/:quizId/report",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  validateId("quizId"),
  getQuizReport
);
router.get(
  "/:quizId/results/export",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  validateId("quizId"),
  exportQuizResultsCsv
);

module.exports = router;
