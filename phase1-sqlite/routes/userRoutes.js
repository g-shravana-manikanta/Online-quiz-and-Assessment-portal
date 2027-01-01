// Module Owner: K Umesh
const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middlewares/authenticateToken");
const { authorizeRoles } = require("../middlewares/roleAuthorization");
const { validateId } = require("../middlewares/validateId");
const {
  getAllUsers,
  getUserById,
  createUser,
  updateUser,
  deleteUser,
} = require("../controllers/userController");

router.get("/", authenticateToken, authorizeRoles(["admin"]), getAllUsers);
router.post("/", authenticateToken, authorizeRoles(["admin"]), createUser);
router.get("/:id", authenticateToken, validateId("id"), getUserById);
router.patch("/:id", authenticateToken, validateId("id"), updateUser);
router.delete("/:id", authenticateToken, authorizeRoles(["admin"]), validateId("id"), deleteUser);

module.exports = router;
