// Module Owner: Gurram Shravana Manikanta
const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middlewares/authenticateToken");
const { authorizeRoles } = require("../middlewares/roleAuthorization");
const { validateId } = require("../middlewares/validateId");
const {
  getAllAttempts,
  getAttemptById,
  getAttemptQuestions,
  saveAnswer,
  submitAttempt,
} = require("../controllers/attemptController");

router.get("/", authenticateToken, getAllAttempts);
router.get("/:id", authenticateToken, validateId("id"), getAttemptById);
router.get("/:id/questions", authenticateToken, validateId("id"), getAttemptQuestions);
router.put(
  "/:id/answers",
  authenticateToken,
  authorizeRoles(["student"]),
  validateId("id"),
  saveAnswer
);
router.post(
  "/:id/submit",
  authenticateToken,
  authorizeRoles(["student"]),
  validateId("id"),
  submitAttempt
);

module.exports = router;
