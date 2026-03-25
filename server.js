// ══════════════════════════════════════════════════════════════
//  NEKOCHAT v2 — server.js
//  All config comes from environment variables (.env locally,
//  or the Render/Railway dashboard when hosted online).
// ══════════════════════════════════════════════════════════════

const express    = require("express");
const http       = require("http");
const { Server } = require("socket.io");
const mongoose   = require("mongoose");
const session    = require("express-session");
const MongoStore = require("connect-mongo");
const helmet     = require("helmet");
const sanitize   = require("express-mongo-sanitize");
const rateLimit  = require("express-rate-limit");
const path       = require("path");

// Load .env file when running locally (ignored on Render — env vars set in dashboard)
try { require("fs").existsSync(".env") && require("child_process")
  .execSync(""); } catch {}
if (require("fs").existsSync(".env")) {
  require("fs").readFileSync(".env","utf8").split("\n").forEach(line => {
    const [k,...v] = line.split("=");
    if (k && !k.startsWith("#") && v.length) process.env[k.trim()] = v.join("=").trim();
  });
}

const MONGODB_URI    = process.env.MONGODB_URI    || "‎mongodb+srv://THUGXIC:SCRAM@cluster0.aqpyfem.mongodb.net/?appName=Cluster0";
const SESSION_SECRET = process.env.SESSION_SECRET || "dev-secret-change-me";
const PORT           = process.env.PORT           || 3000;
const IS_PROD        = process.env.NODE_ENV       === "production";

// ── Guard: warn clearly if MongoDB URI is missing ─────────────
if (!MONGODB_URI || MONGODB_URI.includes("YOUR_USER")) {
  console.error("\n❌  MONGODB_URI is not set!");
  console.error("   → Locally:  copy .env.example to .env and fill it in");
  console.error("   → On Render: add MONGODB_URI in Environment Variables\n");
}

// ── Connect MongoDB ───────────────────────────────────────────
mongoose.connect(MONGODB_URI)
  .then(() => console.log("✅  MongoDB connected"))
  .catch(e  => console.error("❌  MongoDB:", e.message));

// ── App Setup ─────────────────────────────────────────────────
const app    = express();
const server = http.createServer(app);

app.set("trust proxy", 1); // needed for rate limiting behind Render's proxy

app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc:  ["'self'", "'unsafe-inline'"],
      styleSrc:   ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
      fontSrc:    ["'self'", "https://fonts.gstatic.com"],
      connectSrc: ["'self'", "wss:", "ws:"],
      mediaSrc:   ["'self'", "blob:"],
      imgSrc:     ["'self'", "data:"],
    },
  },
}));

app.use(sanitize());
app.use(express.json({ limit: "10kb" }));
app.use(express.urlencoded({ extended: true, limit: "10kb" }));

// ── Rate Limiting ─────────────────────────────────────────────
app.use("/auth", rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  message: { success: false, message: "Too many attempts. Try again in 15 minutes." },
}));
app.use("/api", rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  message: { success: false, message: "Too many requests." },
}));

// ── Session ───────────────────────────────────────────────────
const sessionMiddleware = session({
  name:   "neko.sid",
  secret: SESSION_SECRET,
  resave: false,
  saveUninitialized: false,
  store: MongoStore.create({ mongoUrl: MONGODB_URI, touchAfter: 24 * 3600 }),
  cookie: {
    secure:   IS_PROD,   // true on Render (HTTPS), false locally
    httpOnly: true,
    maxAge:   7 * 24 * 60 * 60 * 1000,
    sameSite: "strict",
  },
});
app.use(sessionMiddleware);

// ── Static + Routes ───────────────────────────────────────────
app.use(express.static(path.join(__dirname, "public")));
app.use("/auth", require("./routes/auth"));
app.use("/api",  require("./routes/api"));

app.get("/",     (_req, res) => res.sendFile(path.join(__dirname, "public", "index.html")));
app.get("/chat", (req,  res) => {
  if (!req.session.userId) return res.redirect("/");
  res.sendFile(path.join(__dirname, "public", "chat.html"));
});
app.use((_req, res) => res.status(404).json({ message: "Not found" }));

// ── Socket.io ─────────────────────────────────────────────────
const io = new Server(server, { cors: { origin: false }, pingTimeout: 60000 });

// Share session with sockets
io.use((socket, next) => sessionMiddleware(socket.request, {}, next));

const online = new Map(); // userId → socketId

io.on("connection", async (socket) => {
  const sess   = socket.request.session;
  const userId = sess?.userId;
  if (!userId) return socket.disconnect(true);

  online.set(userId, socket.id);
  io.emit("presence", { userId, online: true });

  // Messaging
  socket.on("send_message", async ({ toUserId, content }) => {
    try {
      if (!content || typeof content !== "string") return;
      const clean = content.trim().slice(0, 2000);
      if (!clean) return;

      const User    = require("./models/User");
      const Message = require("./models/Message");

      const me = await User.findById(userId).select("friends").lean();
      if (!me?.friends.map(String).includes(String(toUserId))) return;

      const msg = await Message.create({ from: userId, to: toUserId, content: clean });
      const payload = {
        _id: msg._id, createdAt: msg.createdAt, content: clean,
        from: { _id: userId, username: sess.username },
        to: toUserId,
      };

      const dest = online.get(toUserId);
      if (dest) io.to(dest).emit("new_message", payload);
      socket.emit("new_message", payload);
    } catch (e) { console.error("msg:", e.message); }
  });

  // Typing
  socket.on("typing", ({ toUserId, isTyping }) => {
    const s = online.get(toUserId);
    if (s) io.to(s).emit("typing", { fromUserId: userId, isTyping: !!isTyping });
  });

  // WebRTC signaling
  socket.on("call_offer",    ({ toUserId, offer, callType }) => {
    const s = online.get(toUserId);
    if (!s) return socket.emit("call_failed", { reason: "User is offline" });
    io.to(s).emit("call_offer", { fromUserId: userId, fromUsername: sess.username, offer, callType });
  });
  socket.on("call_answer",   ({ toUserId, answer })    => { const s = online.get(toUserId); if (s) io.to(s).emit("call_answer",   { answer }); });
  socket.on("ice_candidate", ({ toUserId, candidate }) => { const s = online.get(toUserId); if (s) io.to(s).emit("ice_candidate", { candidate }); });
  socket.on("call_end",      ({ toUserId })             => { const s = online.get(toUserId); if (s) io.to(s).emit("call_ended"); });
  socket.on("call_reject",   ({ toUserId })             => { const s = online.get(toUserId); if (s) io.to(s).emit("call_rejected"); });

  socket.on("disconnect", () => {
    online.delete(userId);
    io.emit("presence", { userId, online: false });
  });
});

// ── Start ─────────────────────────────────────────────────────
server.listen(PORT, () => console.log(`\n🐱  NekoChat running → http://localhost:${PORT}\n`));
