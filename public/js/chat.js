"use strict";

// ── State ─────────────────────────────────────────────────────
let me = null, socket = null;
let friends = [], onlineSet = new Set(), unread = {};
let activeFriendId = null, activeFriendName = "";
let typingTimer = null, iAmTyping = false;
let pc = null, localStream = null, callType = null;
let incomingOffer = null, incomingCallerId = null;

const ICE = { iceServers:[{urls:"stun:stun.l.google.com:19302"},{urls:"stun:stun1.l.google.com:19302"}] };

// ── Boot ──────────────────────────────────────────────────────
(async () => {
  try {
    const r = await fetch("/auth/me");
    if (!r.ok) return (location.href = "/");
    const d = await r.json();
    if (!d.success) return (location.href = "/");
    me = d.user;
  } catch { return (location.href = "/"); }

  applyTheme(localStorage.getItem("nkTheme") || me.theme || "pink");
  initSocket();
  await Promise.all([loadFriends(), loadUnread(), loadRequests()]);
  g("myAv").textContent  = me.username[0].toUpperCase();
  g("myName").textContent = me.username;
})();

// ── Theme ─────────────────────────────────────────────────────
function applyTheme(t) {
  document.body.className = t;
  localStorage.setItem("nkTheme", t);
  const p = t === "pink";
  g("brand").textContent      = p ? "🐾 NekoChat"                        : "⚡ ANICHAT";
  g("welcomeIco").textContent = p ? "🐱"                                  : "⚡";
  g("welcomeH").textContent   = p ? "Welcome to NekoChat!"                : "ENTER THE DIGITAL REALM";
  g("welcomeP").textContent   = p ? "Select a friend to start chatting ✨" : "SELECT A CONTACT. BEGIN TRANSMISSION.";
  fetch("/api/theme", { method:"POST", headers:h(), body:JSON.stringify({theme:t}) });
}

function toggleTheme() {
  applyTheme(document.body.classList.contains("pink") ? "blue" : "pink");
}

// ── Socket ────────────────────────────────────────────────────
function initSocket() {
  socket = io();

  socket.on("presence", ({userId, online}) => {
    online ? onlineSet.add(userId) : onlineSet.delete(userId);
    const dot = document.querySelector(`#fi-${userId} .fi-dot`);
    if (dot) dot.className = "fi-dot" + (online ? " on" : "");
    if (activeFriendId === userId) setChatStatus(online);
  });

  socket.on("new_message", (msg) => {
    const fromId = typeof msg.from === "object" ? msg.from._id : msg.from;
    if (fromId === activeFriendId || (fromId === me._id && msg.to === activeFriendId)) {
      appendBubble(msg); scrollBottom();
    } else if (fromId !== me._id) {
      unread[fromId] = (unread[fromId] || 0) + 1;
      refreshUnreadBadge(fromId);
    }
  });

  socket.on("typing", ({fromUserId, isTyping}) => {
    if (fromUserId !== activeFriendId) return;
    g("typingWho").textContent = activeFriendName;
    g("typingRow").style.display = isTyping ? "flex" : "none";
  });

  socket.on("call_offer", ({fromUserId, fromUsername, offer, callType:ct}) => {
    incomingOffer = offer; incomingCallerId = fromUserId; callType = ct;
    g("icAv").textContent  = fromUsername[0].toUpperCase();
    g("icName").textContent = fromUsername;
    g("icType").textContent = ct === "video" ? "📹 video calling…" : "📞 voice calling…";
    g("incomingToast").style.display = "flex";
  });

  socket.on("call_answer",   async ({answer})    => { if (pc) await pc.setRemoteDescription(new RTCSessionDescription(answer)); g("callState").textContent = "Connected ✓"; });
  socket.on("ice_candidate", async ({candidate}) => { if (pc && candidate) await pc.addIceCandidate(new RTCIceCandidate(candidate)); });
  socket.on("call_ended",    () => cleanupCall("Call ended"));
  socket.on("call_rejected", () => cleanupCall("Call declined"));
  socket.on("call_failed",   ({reason}) => cleanupCall(reason));
}

// ── Friends ───────────────────────────────────────────────────
async function loadFriends() {
  const d = await (await fetch("/api/friends")).json();
  friends = d.friends || [];
  renderFriends();
}

function renderFriends() {
  const el = g("friendsList");
  if (!friends.length) { el.innerHTML = `<div class="empty-msg">No friends yet — add someone with ➕</div>`; return; }
  el.innerHTML = friends.map(f => `
    <div class="fi${activeFriendId===f._id?" active":""}" id="fi-${f._id}" onclick="openChat('${f._id}','${esc(f.username)}')">
      <div class="fi-av">${f.username[0].toUpperCase()}<div class="fi-dot${onlineSet.has(f._id)?" on":""}"></div></div>
      <div class="fi-info">
        <div class="fi-name">${esc(f.username)}</div>
        <div class="fi-email">${esc(f.email)}</div>
      </div>
      ${unread[f._id]?`<div class="unread-badge">${unread[f._id]}</div>`:""}
    </div>`).join("");
}

function refreshUnreadBadge(uid) {
  const el = document.getElementById(`fi-${uid}`); if (!el) return;
  let b = el.querySelector(".unread-badge");
  if (unread[uid]) {
    if (!b) { b = document.createElement("div"); b.className = "unread-badge"; el.appendChild(b); }
    b.textContent = unread[uid];
  } else b?.remove();
}

async function loadUnread() {
  const d = await (await fetch("/api/messages/unread/counts")).json();
  unread = d.counts || {};
}

async function loadRequests() {
  const d = await (await fetch("/api/friends/requests")).json();
  const reqs = d.requests || [];
  g("reqCount").textContent = reqs.length;
  g("reqBanner").style.display = reqs.length ? "flex" : "none";
}

// ── Open Chat ─────────────────────────────────────────────────
async function openChat(friendId, friendName) {
  activeFriendId = friendId; activeFriendName = friendName;
  g("welcome").style.display  = "none";
  g("chatView").style.display = "flex";
  g("chatAv").textContent     = friendName[0].toUpperCase();
  g("chatName").textContent   = friendName;
  setChatStatus(onlineSet.has(friendId));
  delete unread[friendId]; refreshUnreadBadge(friendId);
  document.querySelectorAll(".fi").forEach(el => el.classList.remove("active"));
  document.getElementById(`fi-${friendId}`)?.classList.add("active");
  g("sidebar").classList.remove("sb-open");
  g("messages").innerHTML = `<div class="msgs-load">Loading…</div>`;
  try {
    const d = await (await fetch(`/api/messages/${friendId}`)).json();
    renderMessages(d.messages || []);
  } catch { g("messages").innerHTML = `<div class="msgs-load">Failed to load messages.</div>`; }
}

function setChatStatus(online) {
  const el = g("chatStatus");
  el.textContent = online ? "online" : "offline";
  el.className = "chat-status-txt" + (online ? " on" : "");
}

function renderMessages(msgs) {
  const box = g("messages"); box.innerHTML = "";
  if (!msgs.length) { box.innerHTML = `<div class="msgs-load">No messages yet. Say hi! 👋</div>`; return; }
  let lastDate = "";
  msgs.forEach(msg => {
    const d = new Date(msg.createdAt).toLocaleDateString();
    if (d !== lastDate) {
      lastDate = d;
      const div = document.createElement("div"); div.className = "date-div";
      div.innerHTML = `<span>${fmtDate(msg.createdAt)}</span>`; box.appendChild(div);
    }
    appendBubble(msg, box);
  });
  scrollBottom();
}

function appendBubble(msg, container) {
  container = container || g("messages");
  const fromId = typeof msg.from === "object" ? msg.from._id : msg.from;
  const out = fromId === me._id;
  const div = document.createElement("div"); div.className = `msg ${out?"out":"in"}`;
  div.innerHTML = `<div class="bubble">${esc(msg.content)}</div><div class="msg-time">${fmtTime(msg.createdAt)}</div>`;
  container.appendChild(div);
}

function scrollBottom() { const m = g("messages"); m.scrollTop = m.scrollHeight; }

// ── Send ──────────────────────────────────────────────────────
function sendMsg() {
  const input = g("msgInput");
  const content = input.value.trim();
  if (!content || !activeFriendId) return;
  socket.emit("send_message", { toUserId: activeFriendId, content });
  input.value = ""; input.style.height = "auto"; stopTyping();
}

function onKey(e) {
  if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMsg(); return; }
  e.target.style.height = "auto";
  e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px";
}

function onInput(e) {
  e.target.style.height = "auto";
  e.target.style.height = Math.min(e.target.scrollHeight, 120) + "px";
  if (!activeFriendId) return;
  if (!iAmTyping) { iAmTyping = true; socket.emit("typing", { toUserId: activeFriendId, isTyping: true }); }
  clearTimeout(typingTimer);
  typingTimer = setTimeout(stopTyping, 2000);
}

function stopTyping() {
  if (iAmTyping && activeFriendId) { iAmTyping = false; socket.emit("typing", { toUserId: activeFriendId, isTyping: false }); }
}

function goBack() { g("sidebar").classList.add("sb-open"); }

// ── Modals ────────────────────────────────────────────────────
function openModal(name) {
  g("modalBg").className = "modal-bg open";
  g("modal-addFriend").style.display = name === "addFriend" ? "block" : "none";
  g("modal-requests").style.display  = name === "requests"  ? "block" : "none";
  if (name === "addFriend") { g("friendQ").value = ""; g("searchResults").innerHTML = ""; setTimeout(() => g("friendQ").focus(), 80); }
  else renderRequestsList();
}

function closeModal() { g("modalBg").className = "modal-bg"; }
document.addEventListener("keydown", e => { if (e.key === "Escape") closeModal(); });

let sTimer;
async function searchUsers() {
  clearTimeout(sTimer);
  sTimer = setTimeout(async () => {
    const q = g("friendQ").value.trim();
    const res = g("searchResults");
    if (q.length < 2) { res.innerHTML = ""; return; }
    const d = await (await fetch(`/api/users/search?q=${encodeURIComponent(q)}`)).json();
    const users = d.users || [];
    if (!users.length) { res.innerHTML = `<div style="text-align:center;color:var(--t2);padding:16px;font-size:.82rem">No users found</div>`; return; }
    res.innerHTML = users.map(u => `
      <div class="su-row">
        <div class="fi-av" style="width:38px;height:38px;font-size:.88rem">${u.username[0].toUpperCase()}</div>
        <div class="su-info"><div class="su-name">${esc(u.username)}</div><div class="su-email">${esc(u.email)}</div></div>
        <button class="su-btn" onclick="sendReq('${u._id}',this)">Add</button>
      </div>`).join("");
  }, 350);
}

async function sendReq(uid, btn) {
  btn.disabled = true; btn.textContent = "…";
  const d = await (await fetch("/api/friends/request", { method:"POST", headers:h(), body:JSON.stringify({userId:uid}) })).json();
  btn.textContent = d.success ? "✅ Sent" : (d.message || "Error");
  if (d.message === "Friends added!") await loadFriends();
}

async function renderRequestsList() {
  const d = await (await fetch("/api/friends/requests")).json();
  const reqs = d.requests || [];
  const box = g("requestsList");
  if (!reqs.length) { box.innerHTML = `<div style="text-align:center;color:var(--t2);padding:22px;font-size:.84rem">No pending requests 🎉</div>`; return; }
  box.innerHTML = reqs.map(r => `
    <div class="rq-row" id="rq-${r._id}">
      <div class="fi-av" style="width:37px;height:37px;font-size:.88rem">${r.username[0].toUpperCase()}</div>
      <div class="su-info"><div class="su-name">${esc(r.username)}</div><div class="su-email">${esc(r.email)}</div></div>
      <div class="rq-actions">
        <button class="rq-a" onclick="answerReq('${r._id}',true)">✓</button>
        <button class="rq-r" onclick="answerReq('${r._id}',false)">✕</button>
      </div>
    </div>`).join("");
}

async function answerReq(uid, accept) {
  await fetch(`/api/friends/${accept?"accept":"reject"}`, { method:"POST", headers:h(), body:JSON.stringify({userId:uid}) });
  document.getElementById(`rq-${uid}`)?.remove();
  await loadRequests();
  if (accept) await loadFriends();
}

async function doLogout() {
  await fetch("/auth/logout", { method:"POST" });
  localStorage.removeItem("nkTheme");
  location.href = "/";
}

// ── WebRTC Calls ──────────────────────────────────────────────
async function startCall(type) {
  if (!activeFriendId) return;
  callType = type;
  showCallOverlay(activeFriendName, "Calling…");
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio:true, video: type==="video" });
    if (type === "video") { g("videoWrap").style.display="block"; g("camBtn").style.display="flex"; g("localVid").srcObject=localStream; }
    pc = buildPC(activeFriendId);
    localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    socket.emit("call_offer", { toUserId:activeFriendId, offer, callType:type });
  } catch(e) { console.error(e); cleanupCall("Cannot access microphone/camera"); }
}

async function acceptCall() {
  g("incomingToast").style.display = "none";
  const name = g("icName").textContent;
  showCallOverlay(name, "Connecting…");
  try {
    localStream = await navigator.mediaDevices.getUserMedia({ audio:true, video: callType==="video" });
    if (callType==="video") { g("videoWrap").style.display="block"; g("camBtn").style.display="flex"; g("localVid").srcObject=localStream; }
    pc = buildPC(incomingCallerId);
    localStream.getTracks().forEach(t => pc.addTrack(t, localStream));
    await pc.setRemoteDescription(new RTCSessionDescription(incomingOffer));
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit("call_answer", { toUserId:incomingCallerId, answer });
  } catch(e) { console.error(e); cleanupCall("Cannot access microphone/camera"); }
}

function rejectCall() {
  g("incomingToast").style.display = "none";
  socket.emit("call_reject", { toUserId:incomingCallerId });
  incomingOffer = null; incomingCallerId = null;
}

function buildPC(remoteId) {
  const conn = new RTCPeerConnection(ICE);
  conn.onicecandidate = e => { if (e.candidate) socket.emit("ice_candidate", { toUserId:remoteId, candidate:e.candidate }); };
  conn.ontrack = e => { if (e.streams[0]) g("remoteVid").srcObject = e.streams[0]; };
  conn.onconnectionstatechange = () => {
    if (conn.connectionState === "connected") g("callState").textContent = "Connected ✓";
    if (["failed","disconnected","closed"].includes(conn.connectionState)) cleanupCall("Connection lost");
  };
  return conn;
}

function showCallOverlay(name, state) {
  g("callOverlay").style.display = "flex";
  g("callAv").textContent    = name[0].toUpperCase();
  g("callWho").textContent   = name;
  g("callState").textContent = state;
}

function endCall() {
  const to = activeFriendId || incomingCallerId;
  if (to) socket.emit("call_end", { toUserId:to });
  cleanupCall("Call ended");
}

function cleanupCall(msg) {
  g("callOverlay").style.display   = "none";
  g("incomingToast").style.display = "none";
  g("videoWrap").style.display     = "none";
  g("camBtn").style.display        = "none";
  if (localStream) { localStream.getTracks().forEach(t => t.stop()); localStream = null; }
  if (pc) { pc.close(); pc = null; }
  incomingOffer = null; incomingCallerId = null;
}

let muted = false, camOff = false;
function toggleMute() { muted = !muted; localStream?.getAudioTracks().forEach(t => t.enabled = !muted); g("muteBtn").textContent = muted?"🔇":"🎙️"; }
function toggleCam()  { camOff = !camOff; localStream?.getVideoTracks().forEach(t => t.enabled = !camOff); g("camBtn").textContent = camOff?"📵":"📷"; }

// ── Helpers ───────────────────────────────────────────────────
function g(id) { return document.getElementById(id); }
function h()   { return { "Content-Type":"application/json" }; }
function esc(s) { return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;"); }
function fmtTime(iso) { return new Date(iso).toLocaleTimeString([],{hour:"2-digit",minute:"2-digit"}); }
function fmtDate(iso) {
  const d=new Date(iso), n=new Date(), y=new Date(n); y.setDate(n.getDate()-1);
  if (d.toDateString()===n.toDateString()) return "Today";
  if (d.toDateString()===y.toDateString()) return "Yesterday";
  return d.toLocaleDateString([],{weekday:"long",month:"short",day:"numeric"});
}
