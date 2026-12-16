# Privacy & Security (Phase 1) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Per-crew isolation of realtime deletes, location levels, city + time zone per person, relationship mode, per-person reminders, a Privacy screen with export and account deletion.

**Architecture:** Additive SQL migration (new columns with defaults, two new tables, triggers, two RPCs) in `supabase/schema.sql`; backend methods in `src/backend/{types,supabase,demo}.ts`; a pure module `src/game/privacy.ts` (rounding, export) and `api/_lib/schedule.ts` (who is due in this hour); UI in a new `src/screens/PrivacySheet.tsx` opened from Settings.

**Tech Stack:** React/Vite/TS, Supabase (Postgres RLS, Realtime), Vercel functions + crons, vitest, Playwright.

**Spec:** `docs/superpowers/specs/2026-12-16-privacy-security-design.md`

## Global Constraints
- Branch `privacy`. No prod migration, no prod deploy without the owner's OK. Previews use the demo (`?demo`): preview builds talk to the prod database, which has none of the new columns.
- The migration only adds: no column dropped, no row rewritten except `location_level` backfill from `share_location`.
- Every new UI string in `en.ts`, `uk.ts`, `ru.ts`; tone rules from HANDOFF (no gendered past tense; names never after prepositions).
- No paid services. Free crons only (Hobby: once a day each, up to 100).
- The client never holds a service role key.
- Location levels: `'city' | 'approx' | 'precise'`. Approx grid: 0.02° (~2 km). City coordinates: rounded to 0.01°.

## Review Focus
1. Old cached PWA (still writing `share_location`, `lat`, `lng`) after the migration: the trigger must keep its writes consistent with `location_level` (Task 2 SQL test).
2. Crew cascade delete firing tombstone triggers: no FK on `deleted_rows.crew_id`, otherwise deleting the last member breaks (Task 1 and Task 6 SQL tests).
3. A cron hour firing twice: `reminder_log` stops the second push (Task 5 SQL test).
4. A profile with no `tz` (never opened the new app): falls back to `America/New_York` (Task 5 unit test).
5. A partner on `approx` must never appear as an exact dot on the map, even if the row holds precise numbers from an old client (Task 2: server rounding + map circle).

---

### Task 1: Realtime isolation of deletes
**Files:** `supabase/schema.sql`, `supabase/test/test.sql`, `src/backend/supabase.ts`
**Produces:** table `public.deleted_rows(id bigserial pk, crew_id uuid not null, tbl text not null, row_id text not null, at timestamptz default now())`; RLS select `crew_id = my_crew()`; no insert/update/delete policy; in `supabase_realtime` publication; trigger function `note_delete()` (security definer) on every crew table, which also prunes rows older than 1 day.
- [ ] SQL test: crew A deletes a place → tombstone visible to A, invisible to B; B cannot insert into `deleted_rows`; deleting a crew whose rows cascade does not error.
- [ ] Implement in schema (idempotent: `create table if not exists`, `drop trigger if exists`).
- [ ] Client: replace the unfiltered `DELETE` listeners with one `INSERT` listener on `deleted_rows` filtered `crew_id=eq.<cid>` → `cb(row_id)`.
- [ ] `bash scripts/test-sql.sh` → ALL SQL TESTS PASSED; `npx tsc -b`.

### Task 2: Location levels
**Files:** `supabase/schema.sql`, `supabase/test/test.sql`, `src/game/types.ts`, `src/game/privacy.ts` (+test), `src/store.tsx`, `src/screens/MapScreen.tsx`, `src/backend/demo.ts`, `src/game/fixtures.ts`
**Produces:** `profiles.location_level text not null default 'city' check in (city, approx, precise)`; backfill `precise` where `share_location`; trigger `profiles_location_guard` (before insert/update): city → lat/lng/location_at null; approx → round to 0.02; keeps `share_location = level <> 'city'`; if only `share_location` changed (old client) → level `precise`/`city`. `roundApprox(p: {lat,lng}): {lat,lng}` in `privacy.ts`.
- [ ] Unit: `roundApprox({lat:40.74113,lng:-73.98972})` → `{lat:40.74,lng:-73.98}`; idempotent.
- [ ] SQL: approx update with precise numbers is stored rounded; city wipes coordinates; old-client `share_location=true` → level precise.
- [ ] Store: upload only when level ≠ city; approx sends `roundApprox(position)`. Mission unlock stays local.
- [ ] Map: partner on approx drawn as a ~2 km translucent circle, not a dot.

### Task 3: City and time zone
**Files:** schema/test, `types.ts`, `src/store.tsx`, `src/lib/mapStyle.ts` (reuse `searchPlaces`), demo
**Produces:** `profiles.city text not null default ''` (≤ 80), `city_lat/city_lng double precision` (rounded 0.01), `time_zone text` (null or `^[A-Za-z_]+(/[A-Za-z0-9_+-]+)*$`, ≤ 64). Store syncs `time_zone` to `Intl.DateTimeFormat().resolvedOptions().timeZone` after load when it differs. (Named `time_zone`, not `tz`: existing SQL functions have a `tz` parameter that would become ambiguous.)
- [ ] SQL: bad tz rejected; city too long rejected.
- [ ] Store sync (only when changed; never in a loop).

### Task 4: Relationship mode
**Files:** schema/test, `types.ts`, `src/backend/*` (`updateCrew` accepts `mode`), `PhoneScreen.tsx` CrewSettings
**Produces:** `crews.mode text null check in (long_distance, together, hybrid)`.
- [ ] Segmented control in crew settings; either partner can change it.

### Task 5: Reminders by each person's clock
**Files:** `api/_lib/schedule.ts` (+test), `api/cron.ts`, `vercel.json`, schema/test
**Produces:** `dueKinds(now: Date, tz: string | null): { daily: string | null; monthly: string | null }`: `daily` = local day if local hour is 20; `monthly` = local day if it is the 1st and local hour is 10; invalid/null tz → `America/New_York`. Table `reminder_log(user_id uuid, kind text, day date, pk(user_id,kind,day))`, no client policies. Job `hourly`: for each subscribed person, if due and the `reminder_log` insert succeeds, send money (if no entry that local day) + tomorrow-on-calendar (by that person's local tomorrow) / monthly recap. `vercel.json`: 24 entries `/api/cron?job=hourly&h=<H>` at `0 <H> * * *`; old `daily`/`monthly` stay callable by hand but leave the schedule.
- [ ] Unit: NY at 01:30Z in January → daily; NY at 00:30Z in July → daily (20:30 EDT); Kyiv at 18:10Z → daily; 1st at 15:00Z NY winter → monthly; null tz → NY; garbage tz → NY.
- [ ] SQL: `reminder_log` duplicate insert → conflict (do nothing) and authenticated users cannot read it.

### Task 6: Account deletion and data export
**Files:** schema/test, `src/backend/*` (`myPhotoPaths()`, `deleteAccount()`), `src/game/privacy.ts` (`exportMine(world, me): object`)
**Produces:** RPC `my_photo_paths() returns setof text` (names in bucket photos where owner = auth.uid()); RPC `delete_my_account()` security definer: remember crew, `delete from auth.users where id = auth.uid()`, delete the crew if no profile is left in it. Client: remove photos in batches of 100, call RPC, sign out.
- [ ] SQL: A deletes → A's profile, places, money gone; B's profile, B's own places and money remain; crew remains; when B also deletes → crew gone; nobody can call it for another id.
- [ ] Unit: `exportMine` contains my profile, my money entries, my places, the crew's events and missions, and no partner secrets.

### Task 7: Privacy screen
**Files:** `src/screens/PrivacySheet.tsx`, `PhoneScreen.tsx` (Settings row), `src/i18n/{en,uk,ru}.ts`, `src/styles/app.css`, `scripts/check-privacy.cjs`, `scripts/check-i18n.cjs` (screen `privacy`)
- [ ] Sections: What we keep / Who sees it (plain list); Location (three levels with one-line explanations; selecting precise asks for confirmation); City (Photon search); Time zone (shows the synced zone); Download my data; Delete account (type DELETE).
- [ ] Replace the old share-location toggle row in Settings with a "Privacy" row showing the current level.
- [ ] e2e in demo: open Privacy, switch to approx (partner dot becomes circle on the other phone), export downloads JSON, mode set, delete account returns to sign-in (demo reset).
- [ ] check-i18n en/ru/uk/xx 320/375 clean.

### Task 8: Verify, docs, preview
- [ ] `npx tsc -b`, api tsc, vitest, build, test-sql, all e2e scripts, check-i18n.
- [ ] HANDOFF section "Privacy & Security (ветка privacy, ждёт ок)", ROADMAP status, migration file `.secrets`-free `supabase/migrations/2026-12-16-privacy.sql` ready for the owner's OK.
- [ ] Preview deploy (non-prod) for the demo; screenshots.

## Progress ledger
- Tasks 1–7: complete — SQL (deleted_rows + triggers, publication without DELETE, location guard, city/time_zone, crews.mode, reminder_log, my_photo_paths, delete_my_account), client (realtime notes, levels, approx area on the map, time zone sync, Privacy sheet, crew mode), cron `hourly` + 24 daily crons, EN/UK/RU. Checks: test-sql ALL PASSED, test-sql-upgrade PASSED (main schema + data → this branch), vitest 199/199, tsc + api tsc, build, 13 e2e scripts exit 0 (check-privacy new), check-i18n en/ru/uk/xx 320/375 clean on privacy.
- Ruling: column is `time_zone`, not `tz` — existing SQL functions take a `tz` parameter that would turn ambiguous — cost if wrong: none (naming only).
- Ruling: the realtime publication stops sending DELETE events altogether (`publish = 'insert, update'`) — server-side guarantee that even an old cached app can't receive other couples' ids — cost if wrong: a future feature that wants DELETE events must use deleted_rows instead.
- Ruling: at the `city` level no point is stored, so the secret-mission "impossible jump" check has nothing to compare with (same as before for people with sharing off) — cost if wrong: slightly easier to fake arriving at a secret marker.
- Ruling: the demo hides "Delete my account" (the demo has no account; Reset demo does it) — cost if wrong: none.
- Ruling: reminder_log insert errors other than a duplicate still send (a rare repeat beats a silent evening).
