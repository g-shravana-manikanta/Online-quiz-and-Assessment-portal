// Module Owner: K Umesh
const express = require("express");
const router = express.Router();
const { authenticateToken } = require("../middlewares/authenticateToken");
const { registerUser, loginUser, getMyProfile } = require("../controllers/authController");

router.post("/register", registerUser);
router.post("/login", loginUser);
router.get("/me", authenticateToken, getMyProfile);

module.exports = router;
