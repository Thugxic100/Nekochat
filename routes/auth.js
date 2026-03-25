const express = require("express");
const router  = express.Router();
const { body, validationResult } = require("express-validator");
const User = require("../models/User");

const validate = (req, res, next) => {
  const err = validationResult(req);
  if (!err.isEmpty()) return res.status(400).json({ success: false, message: err.array()[0].msg });
  next();
};

// Register
router.post("/register", [
  body("username").trim().isLength({min:3,max:20}).matches(/^[a-zA-Z0-9_]+$/).withMessage("Username: 3-20 chars, letters/numbers/underscore only"),
  body("email").isEmail().normalizeEmail().withMessage("Valid email required"),
  body("password").isLength({min:8}).withMessage("Password: at least 8 characters")
    .matches(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)/).withMessage("Password needs uppercase, lowercase and a number"),
  body("theme").optional().isIn(["pink","blue"]),
], validate, async (req, res) => {
  try {
    const { username, email, password, theme } = req.body;
    const exists = await User.findOne({ $or: [{ email }, { username }] });
    if (exists) return res.status(400).json({ success: false, message: (exists.email === email ? "Email" : "Username") + " already in use" });

    const user = await User.create({ username, email, password, theme: theme || "pink" });
    req.session.userId   = user._id.toString();
    req.session.username = user.username;
    res.status(201).json({ success: true, user: user.toPublic() });
  } catch (e) {
    console.error(e);
    res.status(500).json({ success: false, message: "Registration failed" });
  }
});

// Login
router.post("/login", [
  body("email").isEmail().normalizeEmail(),
  body("password").notEmpty(),
], validate, async (req, res) => {
  try {
    const { email, password } = req.body;
    const user = await User.findOne({ email }).select("+password");
    const bcrypt = require("bcryptjs");
    if (!user) {
      await bcrypt.compare(password, "$2b$12$fakehashtopreventtimingattacks00000000000000000000000");
      return res.status(401).json({ success: false, message: "Invalid email or password" });
    }
    if (!(await user.comparePassword(password))) {
      return res.status(401).json({ success: false, message: "Invalid email or password" });
    }
    req.session.userId   = user._id.toString();
    req.session.username = user.username;
    res.json({ success: true, user: user.toPublic() });
  } catch (e) {
    res.status(500).json({ success: false, message: "Login failed" });
  }
});

// Logout
router.post("/logout", (req, res) => {
  req.session.destroy(() => { res.clearCookie("neko.sid"); res.json({ success: true }); });
});

// Me
router.get("/me", async (req, res) => {
  if (!req.session.userId) return res.status(401).json({ success: false });
  try {
    const user = await User.findById(req.session.userId).populate("friends","username email");
    if (!user) return res.status(401).json({ success: false });
    res.json({ success: true, user: user.toPublic() });
  } catch { res.status(500).json({ success: false }); }
});

module.exports = router;
