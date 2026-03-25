const express  = require("express");
const router   = express.Router();
const mongoose = require("mongoose");
const User     = require("../models/User");
const Message  = require("../models/Message");

const auth    = (req, res, next) => req.session.userId ? next() : res.status(401).json({ success: false, message: "Not authenticated" });
const validId = (id) => mongoose.Types.ObjectId.isValid(id);

// Search users
router.get("/users/search", auth, async (req, res) => {
  const q = String(req.query.q || "").trim();
  if (q.length < 2) return res.json({ success: true, users: [] });
  const safe = q.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const users = await User.find({
    _id: { $ne: req.session.userId },
    $or: [{ username: { $regex: safe, $options: "i" } }, { email: { $regex: safe, $options: "i" } }],
  }).select("username email").limit(10).lean();
  res.json({ success: true, users });
});

// Send friend request
router.post("/friends/request", auth, async (req, res) => {
  try {
    const { userId } = req.body;
    if (!userId || !validId(userId)) return res.status(400).json({ success: false, message: "Invalid user" });
    if (userId === req.session.userId) return res.status(400).json({ success: false, message: "Cannot add yourself" });
    const [me, target] = await Promise.all([User.findById(req.session.userId), User.findById(userId)]);
    if (!target) return res.status(404).json({ success: false, message: "User not found" });
    if (me.friends.map(String).includes(userId)) return res.status(400).json({ success: false, message: "Already friends" });
    if (target.friendRequests.map(String).includes(req.session.userId)) return res.status(400).json({ success: false, message: "Request already sent" });
    // Auto-accept if they already sent me a request
    if (me.friendRequests.map(String).includes(userId)) {
      await Promise.all([
        User.findByIdAndUpdate(req.session.userId, { $pull: { friendRequests: userId }, $addToSet: { friends: userId } }),
        User.findByIdAndUpdate(userId, { $addToSet: { friends: req.session.userId } }),
      ]);
      return res.json({ success: true, message: "Friends added!" });
    }
    await User.findByIdAndUpdate(userId, { $addToSet: { friendRequests: req.session.userId } });
    res.json({ success: true, message: "Request sent" });
  } catch { res.status(500).json({ success: false, message: "Failed" }); }
});

// Accept request
router.post("/friends/accept", auth, async (req, res) => {
  try {
    const { userId } = req.body;
    await Promise.all([
      User.findByIdAndUpdate(req.session.userId, { $pull: { friendRequests: userId }, $addToSet: { friends: userId } }),
      User.findByIdAndUpdate(userId, { $addToSet: { friends: req.session.userId } }),
    ]);
    res.json({ success: true });
  } catch { res.status(500).json({ success: false }); }
});

// Reject request
router.post("/friends/reject", auth, async (req, res) => {
  await User.findByIdAndUpdate(req.session.userId, { $pull: { friendRequests: req.body.userId } });
  res.json({ success: true });
});

// Get pending requests
router.get("/friends/requests", auth, async (req, res) => {
  const user = await User.findById(req.session.userId).populate("friendRequests","username email").lean();
  res.json({ success: true, requests: user.friendRequests || [] });
});

// Get friends
router.get("/friends", auth, async (req, res) => {
  const user = await User.findById(req.session.userId).populate("friends","username email").lean();
  res.json({ success: true, friends: user.friends || [] });
});

// Get messages
router.get("/messages/:userId", auth, async (req, res) => {
  const { userId } = req.params;
  if (!validId(userId)) return res.status(400).json({ success: false });
  const me = req.session.userId;
  const messages = await Message.find({
    $or: [{ from: me, to: userId }, { from: userId, to: me }],
  }).sort({ createdAt: 1 }).limit(100).populate("from","username").lean();
  await Message.updateMany({ from: userId, to: me, read: false }, { $set: { read: true } });
  res.json({ success: true, messages });
});

// Unread counts
router.get("/messages/unread/counts", auth, async (req, res) => {
  const counts = await Message.aggregate([
    { $match: { to: new mongoose.Types.ObjectId(req.session.userId), read: false } },
    { $group: { _id: "$from", count: { $sum: 1 } } },
  ]);
  const result = {};
  counts.forEach(c => { result[c._id.toString()] = c.count; });
  res.json({ success: true, counts: result });
});

// Update theme
router.post("/theme", auth, async (req, res) => {
  const { theme } = req.body;
  if (!["pink","blue"].includes(theme)) return res.status(400).json({ success: false });
  await User.findByIdAndUpdate(req.session.userId, { theme });
  res.json({ success: true });
});

module.exports = router;
