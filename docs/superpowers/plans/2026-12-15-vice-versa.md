# VICE VERSA Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** An installable PWA where a couple sends each other missions on a live map, with progression, proof photos, reward shop, real-time sync and push.

**Architecture:** React SPA. All game rules are pure TS functions over a `World` snapshot (XP, cash, streaks, achievements are *derived* from history, never stored, so two phones can't disagree). A `Backend` interface has two implementations: Supabase (live) and localStorage (demo, two players, cross-tab sync). Push goes through one Vercel function.

**Tech Stack:** Vite 6, React 18, TypeScript, vitest, maplibre-gl, lucide-react, @fontsource (Anton, Barlow Condensed, Barlow), vite-plugin-pwa (injectManifest), @supabase/supabase-js, web-push.

**Spec:** `docs/superpowers/specs/2026-12-15-vice-versa-design.md`

## Global Constraints
- No GTA names/logos/fonts. App name "VICE VERSA".
- Works as iOS home-screen web app (standalone, safe-area insets, no hover-only UI).
- Demo mode when `VITE_SUPABASE_URL` is unset.
- Mission statuses: offered | active | review | completed | declined | failed | cancelled.
- `assignee = null` means co-op (both players).

## Review Focus
1. Deadline passes while nobody has the app open → mission must show failed on next open (`sweepExpired`).
2. Co-op mission: approver must be the player who did *not* submit (`missionFlow` test).
3. Buying a shop item with insufficient cash → refused (`canAfford` test).
4. First load with existing history must not fire a flood of "incoming mission"/"passed" overlays (seen-set seeded on first load).
5. Joining a crew that already has two players → refused by `join_crew` (SQL test).

---

### Task 1: Scaffold + game rules (pure, tested)
**Files:** `package.json`, `vite.config.ts`, `src/game/{types,progression,wanted,missionFlow,achievements,daily,stats,ideas}.ts`, `src/game/*.test.ts`
**Produces:**
- `types.ts`: `Profile, Crew, Mission, ShopItem, Purchase, DailyCompletion, World, Category, MissionStatus`
- `progression.ts`: `levelThreshold(level)=50*(level-1)*level`; `levelInfo(xp)->{level,floor,next,progress}`; `rankTitle(level)`; `missionRewards(difficulty 1-5)->{xp:[50,100,175,275,400], cash:[100,250,500,1000,2000]}`; `DIRECTOR_XP=15`
- `wanted.ts`: `wantedStars(m, now)->0..5` (>50% time left 0, ≤50% 1, ≤30% 2, ≤15% 3, ≤5% or <1h 4, overdue 5)
- `missionFlow.ts`: `allowedActions(m, me, partnerId)`; `applyAction(m, action, me, now, extra)->Partial<Mission>`; `approverOf(m)`; `recipientsOf(m)`; `sweepExpired(missions, now)->{id,patch}[]`
- `stats.ts`: `playerTotals(world, userId)->{xp,cash,completed,sent,streak,proofs,...}`; `canAfford`
- `achievements.ts`: `achievementsFor(world, userId)->{id,title,desc,icon,progress,target,unlocked}[]`
- `daily.ts`: `dailyChallenges(userId, day)->3 deterministic challenges`
- `ideas.ts`: `randomIdea(category?)`
- [ ] Tests for each module including Review Focus 1–3; run `npx vitest run` → PASS; commit.

### Task 2: Supabase schema + RLS (tested on local Postgres with auth/storage stubs)
**Files:** `supabase/schema.sql`, `supabase/test/{stubs.sql,test.sql}`, `scripts/test-sql.sh`
- Tables: crews, profiles, missions, shop_items, purchases, daily_completions, push_subscriptions; `my_crew()`; RPC `create_crew(name, started_on)`, `join_crew(code)`; signup trigger creates profile; storage bucket `photos` scoped by first folder = crew id; realtime publication.
- [ ] Test: two users isolated from a third crew; join refused when crew full (Review Focus 5); run script → "ALL SQL TESTS PASSED"; commit.

### Task 3: Backends
**Files:** `src/backend/{types,supabase,demo,index}.ts`, `src/lib/{image,push,sound,geo}.ts`
- `Backend` interface: auth, `createCrew`, `joinCrew`, `load(): Promise<World>`, `subscribe(cb)`, `saveMission`, `patchMission`, `deleteMission`, `updateProfile`, `uploadPhoto`, `photoUrl`, `addShopItem`, `deleteShopItem`, `buy`, `redeem`, `completeDaily`, `savePushSubscription`, `notify`.
- [ ] Demo backend test: create → accept → submit → approve updates totals; commit.

### Task 4: UI shell, map, screens, overlays
**Files:** `src/App.tsx`, `src/store.tsx`, `src/screens/*`, `src/components/*`, `src/styles/*.css`, `src/sw.ts`, `index.html`, `public/icons`
- Screens: Boot, Auth, CrewSetup, Map (home), Jobs, Composer, MissionSheet, Progress, Phone (profile, shop, vouchers, memories, settings).
- Overlays: Incoming mission call, Mission Passed, Level Up, toasts; WebAudio SFX.
- [ ] `npm run build` passes; Playwright screenshots of each screen in demo mode at iPhone size; commit.

### Task 5: Push function + deploy docs
**Files:** `api/notify.ts`, `vercel.json`, `README.md` (setup guide), `.env.example`
- [ ] `tsc` on api passes; README walks through Supabase → Vercel → iPhone install; commit.
