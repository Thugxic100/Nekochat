# 🐱 NekoChat — Free Hosting Guide
# Deploy on Render.com + MongoDB Atlas in ~15 minutes, completely free

═══════════════════════════════════════════════════════════════
  STEP 1 — CREATE A FREE MONGODB DATABASE
═══════════════════════════════════════════════════════════════

Your app needs a database to store users and messages.
MongoDB Atlas gives you one free forever.

1. Go to → https://www.mongodb.com/atlas
2. Click "Try Free" → create an account
3. Choose "M0 Free" tier → pick any region → click "Create"
4. On the "Security Quickstart" screen:
   a. Username: pick a username (e.g. "nekoadmin")
   b. Password: click "Autogenerate Secure Password" → COPY IT NOW
   c. Click "Create User"
5. On "Where would you like to connect from?":
   → Select "My Local Environment"
   → In the IP field type:  0.0.0.0/0  (allows all IPs, needed for Render)
   → Click "Add Entry" → Click "Finish and Close"
6. In the left menu click "Database" → click "Connect"
7. Choose "Drivers" → copy the connection string. It looks like:
   mongodb+srv://nekoadmin:<password>@cluster0.xxxxx.mongodb.net/
8. Replace <password> with the password you copied in step 4b
9. Add "nekochat" at the end so it looks like:
   mongodb+srv://nekoadmin:yourpassword@cluster0.xxxxx.mongodb.net/nekochat

✅ Save this string — you'll need it in Step 3.


═══════════════════════════════════════════════════════════════
  STEP 2 — UPLOAD YOUR CODE TO GITHUB
═══════════════════════════════════════════════════════════════

Render deploys from GitHub. You need a free account.

1. Go to → https://github.com → Sign up (free)
2. Click "+" top right → "New repository"
3. Name it: nekochat
4. Set to Private → click "Create repository"
5. On your computer, open a terminal in the nekochat folder:

   git init
   git add .
   git commit -m "first commit"
   git branch -M main
   git remote add origin https://github.com/YOURUSERNAME/nekochat.git
   git push -u origin main

   (Replace YOURUSERNAME with your GitHub username)

✅ Your code is now on GitHub.


═══════════════════════════════════════════════════════════════
  STEP 3 — DEPLOY ON RENDER (FREE)
═══════════════════════════════════════════════════════════════

Render hosts your app for free. No credit card needed.

1. Go to → https://render.com → Sign up with your GitHub account
2. Click "New +" → "Web Service"
3. Click "Connect" next to your nekochat repository
4. Fill in the settings:
   ┌─────────────────────────────────────────────┐
   │ Name:          nekochat (or anything)        │
   │ Region:        Choose closest to you         │
   │ Branch:        main                          │
   │ Runtime:       Node                          │
   │ Build Command: npm install                   │
   │ Start Command: npm start                     │
   │ Plan:          Free                          │
   └─────────────────────────────────────────────┘
5. Scroll down to "Environment Variables" → click "Add Environment Variable"
   Add these one by one:

   Key: MONGODB_URI
   Value: (paste your Atlas connection string from Step 1)

   Key: SESSION_SECRET
   Value: (any long random text, e.g. "my-super-secret-neko-chat-2024-xyz")

   Key: NODE_ENV
   Value: production

6. Click "Create Web Service"
7. Wait ~3 minutes for the first deploy to finish
8. Render gives you a URL like: https://nekochat-xxxx.onrender.com

✅ Your app is LIVE! Share that URL with your friends.


═══════════════════════════════════════════════════════════════
  IMPORTANT NOTES ABOUT THE FREE TIER
═══════════════════════════════════════════════════════════════

⚠️  FREE TIER SPIN-DOWN:
    On Render's free plan, your app "sleeps" after 15 minutes
    of no traffic. The first visit after sleeping takes ~30 seconds
    to wake up. This is normal and free.

    To avoid this, you can:
    → Upgrade to Render's "Starter" plan ($7/month) — stays always on
    → Or use a free service like https://uptimerobot.com to ping
      your app every 10 minutes and keep it awake.

⚠️  VOICE & VIDEO CALLS:
    Calls work on HTTPS (which Render provides automatically ✅).
    They work great for most connections. If calls fail between
    users on strict corporate/university networks, you'd need a
    TURN server (advanced — not needed for most use cases).

⚠️  FREE MONGODB LIMITS:
    MongoDB Atlas free tier gives you 512MB of storage.
    That's enough for tens of thousands of messages.


═══════════════════════════════════════════════════════════════
  RUNNING LOCALLY (for development/testing)
═══════════════════════════════════════════════════════════════

1. Copy the example env file:
   → On Mac/Linux:  cp .env.example .env
   → On Windows:    copy .env.example .env

2. Open .env and fill in your MONGODB_URI from Step 1

3. Install and run:
   npm install
   npm start

4. Open: http://localhost:3000


═══════════════════════════════════════════════════════════════
  UPDATING YOUR APP AFTER CHANGES
═══════════════════════════════════════════════════════════════

Every time you push to GitHub, Render auto-redeploys:

   git add .
   git commit -m "my changes"
   git push

Render will rebuild and redeploy automatically within ~2 minutes.


═══════════════════════════════════════════════════════════════
  QUICK REFERENCE — FREE SERVICES USED
═══════════════════════════════════════════════════════════════

  Service         What it does              Cost
  ─────────────── ──────────────────────── ──────
  MongoDB Atlas   Database (users/messages) FREE (512MB)
  Render.com      Hosts your Node.js app    FREE (with sleep)
  GitHub          Stores your code          FREE

Total cost: $0/month 🎉
