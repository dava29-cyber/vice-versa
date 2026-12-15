# VICE VERSA

**Two players. One city. Real life.** Made for David & Aislinn, New York.

A private, open-world-game-style app for two people. You send each other missions:
errands, romantic gestures, dates, adventures, dares and co-op "heists". Each one can have
a place on the map, objectives, a deadline and a bonus reward. Completing missions earns
XP and cash. XP levels you up through the ranks. Cash buys rewards from your partner's
Reward Shop.

It runs on iPhone as a home-screen app (a PWA), so it doesn't need the App Store.

---

## What's in it

| | |
|---|---|
| **Live map** | A dark neon restyle of OpenStreetMap. Missions show as glowing blips, secret missions as **?**, and you both appear as live player blips (location sharing is optional). The history toggle shows where your completed missions happened. |
| **Missions** | Six categories. Each mission has a briefing, objectives, difficulty (1–5★, which sets the XP and cash), a deadline, a location with an arrival zone, a bonus reward and optional photo proof. |
| **Flow** | Incoming → *accept/decline* → active (tick off objectives) → submit proof → partner *approves* → **MISSION PASSED** |
| **Secret missions** | Hidden until you arrive at the marker, until a set time, or until accepted. |
| **Co-op heists** | Both players are on the job and both get paid. Whoever didn't submit the proof approves it. |
| **Wanted stars** | Heat rises as a deadline gets close. Overdue missions become **MISSION FAILED**. |
| **Progression** | XP → levels → ranks (Tourist → Local → Hustler → Street Legend → Heartbreaker → City Icon → Living Legend → Immortal), 19 achievements, streaks, career stats, and a head-to-head comparison. |
| **Daily challenges** | Three per player per day, different for each of you. They reset at midnight. |
| **My places** | Phone → *My places* → *Add a place*: search an address or drag the map, then name it and pick a kind (home, work, gym, hobby, food, other). Both of your places show on the map in your own colour, and the Mission Planner offers them under *Your places*. |
| **Gifts for achievements** | In Stats, switch to your partner's achievements and tap *Set a gift* on one they haven't unlocked yet. Turn on *Surprise* and they only see "🎁 Gift waiting". When they unlock it, a **GIFT UNLOCKED** screen appears on their phone and the gift lands in their Phone as a voucher to cash in. |
| **Reward Shop** | Each of you stocks rewards ("20-min massage — $800"). Your partner buys them with mission cash and cashes in the voucher whenever they like. |
| **Bank (real money)** | Each of you logs what you **made** and **spent** each day, with a category and note. You see the day's totals for each of you, the month so far, a savings goal, and a chart of what you saved or overspent each day. |
| **Savings** | The Bank's Savings card shows the money you already have put away: the latest balance of each account (Joint, David, Aislinn) and the total, the change since the previous update (the first balance of an account counts as its starting point), when each account was last updated, a small growth chart, and a savings goal with a name (for example "Japan trip, $20,000"). Tap **Update balance** whenever you check your bank; only the newest balance of each account counts. |
| **Monthly recap** | The first time you open the app in a new month, a cinematic **MONTH COMPLETE** screen shows how much you saved together, how much each of you made and spent, the biggest spending category, your best day, your savings at the end of the month and how much they grew, and the comparison with the month before. Past months stay in *Monthly reports*. |
| **Money reminders** | At about 9pm New York time, a push reminds whichever of you hasn't logged today's money yet. On the 1st, you both get a push that the monthly recap is ready. |
| **Memories** | Every proof photo is kept in a gallery. |
| **Cinematics** | Incoming-call screen for new missions, letterboxed MISSION PASSED / FAILED screens, rank-up screen, synthesized sound effects. |
| **Sync & push** | Changes appear on the other phone instantly while it's open. Push notifications cover new missions, proof to review, approvals, purchases and voucher cash-ins. |
| **Mission ideas** | The dice in the Mission Planner fills in one of 39 ready-made missions, including New York ones (Staten Island Ferry at golden hour, Brooklyn Bridge at dawn, pizza crawl, Five Borough Challenge…). |
| **New York map** | The map opens on Midtown Manhattan until GPS answers, and place search prefers New York results. |

All XP, cash, streaks and achievements are **calculated from your shared mission history**,
never stored separately, so the two phones can't disagree.

---

## Try it right now (demo mode)

With no backend configured, the app runs in **demo mode**: a sample crew ("David" and "Aislinn",
with missions around Manhattan and Brooklyn and about eleven weeks of sample money, sample places, gifts and savings) stored only in that browser. Open it in **two tabs** and play one player in each (tap
the yellow *Demo* tag on the map to switch). Send a mission in one tab and the other tab
"rings".

```bash
npm install
npm run dev          # http://localhost:5173
```

Adding `?demo` to the URL forces demo mode even on the live site.

---

## Put it on your phones (about 20 minutes, free)

You'll use two free services:

- **Supabase** stores your accounts, missions and photos, and handles live sync.
- **Vercel** hosts the app and sends push notifications.

### 1. Put the code on GitHub
Create a **private** repository and push this folder to it (or let Claude push it for you).

### 2. Create the database (Supabase)
1. Go to **supabase.com** → *New project*. Pick any name, a strong database password, and the region nearest you.
2. When it's ready, open **SQL Editor** → *New query*. Paste the whole of [`supabase/schema.sql`](supabase/schema.sql) and click **Run**. You should see "Success". It's safe to run again later.
3. Go to **Authentication → Sign In / Providers → Email** and turn **off** "Confirm email" (this makes sign-up instant; it's just the two of you). If you'd rather keep confirmation on, do step 5 first.
4. Go to **Project Settings → API Keys** (or **Data API**) and copy:
   - the **Project URL** (`https://xxxx.supabase.co`)
   - the **anon / publishable** key
   - the **service_role / secret** key (keep this private: it's only for the server)

### 3. Secret keys
Your push-notification keys and reminder secret are already generated in `.secrets/vercel-secrets.txt`.
This folder is git-ignored, so it never goes to GitHub. To make a new push key pair, run `npx web-push generate-vapid-keys`.

### 4. Deploy (Vercel)
1. Go to **vercel.com** → *Add New → Project* → import your GitHub repository. It detects Vite automatically.
2. Before deploying, open **Environment Variables** and add:

   | Name | Value |
   |---|---|
   | `VITE_SUPABASE_URL` | Supabase Project URL |
   | `VITE_SUPABASE_ANON_KEY` | Supabase anon / publishable key |
   | `SUPABASE_SERVICE_ROLE_KEY` | Supabase service_role / secret key |
   | `VITE_VAPID_PUBLIC_KEY` | from `.secrets/vercel-secrets.txt` |
   | `VAPID_PRIVATE_KEY` | from `.secrets/vercel-secrets.txt` |
   | `CRON_SECRET` | from `.secrets/vercel-secrets.txt` (protects the scheduled money reminders) |
   | `VAPID_SUBJECT` | `mailto:` + your email, e.g. `mailto:you@example.com` |

3. Click **Deploy**. You'll get a URL like `https://vice-versa-xyz.vercel.app`.

### 5. Tell Supabase where the app lives
Supabase → **Authentication → URL Configuration** → set **Site URL** to your Vercel URL.

### 6. Install on both iPhones (iOS 16.4 or later)
1. Open the Vercel URL in **Safari**.
2. Tap **Share** → **Add to Home Screen** → **Add**.
3. Open **VICE VERSA from the Home Screen**. Notifications only work in the installed app, not in a Safari tab.
4. **Player 1:** *New player* → sign up → *Start a crew* (name your city, add the day you got together). The **Phone** tab shows a 6-letter invite code.
5. **Player 2:** same steps, but choose *Join with code*.
6. On each phone: **Phone tab → Push notifications → Enable**, then allow location when the map asks.

Vercel runs the two scheduled reminders from `vercel.json` automatically. The free plan allows them, but may deliver each within the hour rather than to the minute.

**Updating an existing setup:** after pulling a new version, run `supabase/schema.sql` in the SQL Editor again. It only adds what's missing (for example the money table) and never deletes data.

That's it. To change anything later, push to GitHub and Vercel redeploys. The phones pick up the new version the next time the app is opened.

---

## Good to know

- **Location only updates while the app is open.** iPhones don't allow web apps to track location in the background. So a secret mission that "unlocks on arrival" unlocks when your partner opens the app there.
  *Workaround:* in the Shortcuts app, create a personal automation "When I arrive at [place]" → *Open URL* → your app URL. It opens the app as you arrive.
- **The free Supabase plan pauses a project after 7 days with no activity.** Normal use keeps it awake. If it does pause, click *Restore* in the Supabase dashboard; nothing is lost.
- **Map data** © OpenStreetMap contributors, tiles from OpenFreeMap. Place search uses Photon by Komoot. Neither needs an API key.
- **The Bank is for real money and is separate from mission cash.** Mission cash ($ next to your name on the map) is game money for the Reward Shop. Nothing connects to a real bank account; you log amounts by hand.
- **Privacy:** every table is locked to your crew by row-level security. Photos are in a private bucket and are only shown through short-lived signed links. A third person can't join a crew that already has two players.
- **The server keeps the rules, not the phone.** Rewards are set from the mission's difficulty, mission moves (accept, complete, approve…) are checked by the database, a voucher costs mission cash you actually have, a daily challenge pays once, and you can only change or delete your own money entries, places and balances. Secret missions and surprise gifts are stored sealed: their text isn't sent to the other phone until the server opens them.
- **Savings:** the first balance you enter for an account is its starting point, not money saved. Growth only counts changes between two of your updates; a month without an update shows the last known total and its date.
- **The intro** plays in full (about 4 seconds) the first time the app opens on a phone; later launches show only the two halves meeting (about 1 second). Tap anywhere to skip. It never plays with *Reduce Motion* on.
- **No signal?** The app keeps what it last loaded, says it's offline, and catches up by itself when the connection is back.

---

## Project layout

```
src/game/        rules, as plain tested functions: missions, XP/levels, wanted stars, stats, achievements, dailies, ideas, money
src/backend/     Backend interface → supabase.ts (live) and demo.ts (localStorage, two tabs = two phones)
src/screens/     Map, Jobs, Mission sheet, Mission Planner, Stats, Phone, onboarding
src/overlays/    Incoming call, Mission Passed/Failed, Rank up
src/lib/         map style + place search, photo compression, push, sound effects, geo helpers
src/sw.ts        service worker: offline app shell + push notifications
api/notify.ts    Vercel function that sends Web Push to your partner
api/cron.ts      scheduled money reminders (daily) and recap push (monthly)
supabase/        schema.sql (+ tests that run it on a local Postgres)
```

```bash
npm test           # game rules + map style (vitest)
npm run test:sql   # schema + security rules on a throwaway local Postgres
npm run test:e2e   # two-player demo flow in Chromium (needs `npm run dev` running)
npm run build      # production build
```

---

## Ideas for season 2

- **Radio stations:** a shared Spotify/Apple Music playlist per category, which starts when a date mission is accepted.
- **Weekly heist:** every Monday the app proposes a big co-op job from your bucket list.
- **Rivalry week:** a 7-day head-to-head where the leader gets a crown blip on the map.
- **Photo mode:** a cinematic filter and letterbox frame added to proof photos automatically.
- **Season finale:** a monthly recap reel of that month's Memories with stats, like a credits roll.
- **Home-base checkpoints:** NFC stickers at home (fridge, bed, front door). Tapping one with the iPhone completes a matching errand objective, via a Shortcuts automation.
- **Random encounters:** a small chance each day that the app drops a surprise side quest nearby.
