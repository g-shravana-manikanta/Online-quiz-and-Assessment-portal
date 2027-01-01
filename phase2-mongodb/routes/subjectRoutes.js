// Module Owner: Diviti Bharadwaj
const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middlewares/authenticateToken");
const { authorizeRoles } = require("../middlewares/roleAuthorization");
const { validateId } = require("../middlewares/validateId");
const {
  getAllSubjects,
  getSubjectById,
  createSubject,
  updateSubject,
  deleteSubject,
} = require("../controllers/subjectController");

router.get("/", authenticateToken, getAllSubjects);
router.get("/:id", authenticateToken, validateId("id"), getSubjectById);
router.post("/", authenticateToken, authorizeRoles(["admin", "instructor"]), createSubject);
router.patch(
  "/:id",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  validateId("id"),
  updateSubject
);
router.delete(
  "/:id",
  authenticateToken,
  authorizeRoles(["admin", "instructor"]),
  validateId("id"),
  deleteSubject
);

module.exports = router;
