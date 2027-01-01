// Module Owner: Diviti Bharadwaj
const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middlewares/authenticateToken");
const { authorizeRoles } = require("../middlewares/roleAuthorization");
const { validateId } = require("../middlewares/validateId");
const {
  getAllQuestions,
  getQuestionById,
  createQuestion,
  updateQuestion,
  deleteQuestion,
  importQuestionsCsv,
} = require("../controllers/questionController");

// Declared before '/:id' so 'import' is not treated as a question ID.
router.post(
  "/import",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  importQuestionsCsv
);

router.get("/", authenticateToken, authorizeRoles(["admin", "instructor"]), getAllQuestions);
router.get(
  "/:id",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  validateId("id"),
  getQuestionById
);
router.post("/", authenticateToken, authorizeRoles(["admin", "instructor"]), createQuestion);
router.patch(
  "/:id",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  validateId("id"),
  updateQuestion
);
router.delete(
  "/:id",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  validateId("id"),
  deleteQuestion
);

module.exports = router;
