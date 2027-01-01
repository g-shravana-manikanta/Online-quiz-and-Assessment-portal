// Module Owner: Kadiyala Sama Kruthika
const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middlewares/authenticateToken");
const { authorizeRoles } = require("../middlewares/roleAuthorization");
const { validateId } = require("../middlewares/validateId");
const {
  getAllResults,
  getResultById,
  createResult,
  updateResult,
  deleteResult,
} = require("../controllers/resultController");

router.get("/", authenticateToken, getAllResults);
router.get("/:id", authenticateToken, validateId("id"), getResultById);
router.post("/", authenticateToken, authorizeRoles(["admin"]), createResult);
router.patch(
  "/:id",
  authenticateToken,
  authorizeRoles(["admin"]),
  validateId("id"),
  updateResult
);
router.delete(
  "/:id",
  authenticateToken,
  authorizeRoles(["admin"]),
  validateId("id"),
  deleteResult
);

module.exports = router;
