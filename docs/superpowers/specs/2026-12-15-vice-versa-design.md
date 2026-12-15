# VICE VERSA — Design

## Intent
A private two-player "life as an open-world game" app for a couple. Each partner creates
missions for the other (errands, romance, dates, adventures, challenges), with locations,
objectives, deadlines and custom rewards. The point: make everyday life together playful
and build a shared record of what you did for each other. Must feel like a cinematic
crime-game HUD (GTA VI-*inspired*: neon sunset palette, letterboxed overlays) — not a
productivity or generic couples app.

## Goals
- Works on both iPhones, separate profiles, shared progress, real-time sync.
- Real, working app (not a prototype), installable without the App Store.
- Push notifications when a mission is assigned / submitted / approved.
- Map-first UI with mission markers and player blips.
- Progression: XP, levels, ranks, achievements, streaks, daily challenges, secret missions,
  completed-mission history, photo proof.

## Non-goals / anti-goals
- No GTA trademarks, logos, Pricedown font, characters or art. Original name and look.
- Not a generic to-do list look. Not multi-couple social network.
- No background location tracking (PWA limitation, accepted by user).

## Approaches considered
1. **Installable PWA + Supabase + Vercel (chosen).** Free, instant updates, iOS 16.4+ web
   push for home-screen apps. Location only while app is open.
2. Native (Expo/Swift) via TestFlight/ad-hoc — background geofencing but needs Mac +
   $99/yr developer account. Rejected by user.
3. Self-hosted Node + SQLite server — needs a paid always-on host with persistent disk;
   more ops for the couple. Rejected.

## Decided how
- Frontend: Vite + React + TypeScript, custom CSS (no UI kit), MapLibre GL with free
  OpenFreeMap vector tiles restyled to a dark neon palette, vite-plugin-pwa (injectManifest
  service worker that also handles push).
- Backend: Supabase — email/password auth, Postgres with row-level security scoped to a
  "crew" (the couple), Realtime for live sync, private Storage bucket for proof photos/avatars.
- Push: Vercel serverless function `/api/notify` using `web-push` + VAPID keys; client calls
  it with its Supabase JWT after creating a notification-worthy event; function verifies
  the user, looks up the partner's subscriptions with the service-role key, sends push.
- Demo mode: when Supabase env vars are absent, a localStorage backend with two seeded
  players lets the app be tried (and screenshot-tested) without setup.

## Features
- Pairing: create crew → invite code → partner joins. Profile: name, avatar, color, title.
- Missions: title, briefing, category (Errand, Romance, Date, Adventure, Challenge, Heist/co-op),
  difficulty 1–5 (drives XP + cash), assignee (partner or both), optional map location +
  radius, objectives checklist, deadline, custom reward text, proof-photo requirement,
  secret flag (details hidden until within radius or until unlock time).
- Lifecycle: offered → active (accepted) → review (proof submitted) → completed (creator
  approves) | declined | failed (deadline passed). No-proof missions complete directly.
- Wanted stars rise as deadline approaches. "Incoming mission" call overlay. MISSION PASSED
  cinematic overlay. Synthesized SFX (Web Audio).
- Progression: XP → level curve, rank titles, achievements computed from history, daily
  challenges (deterministic per day per player), streaks, stats comparison, Memories gallery.
- Economy: missions pay $ cash; each partner stocks a Reward Shop the other buys from;
  purchases appear as redeemable vouchers.
- "Surprise me" mission idea generator; days-together counter.

## Left to the builder
Exact level curve, achievement list, palette details, template library contents.
