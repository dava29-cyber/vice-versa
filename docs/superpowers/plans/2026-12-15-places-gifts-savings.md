# Places, Gifts and Savings Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add My places on the map, partner-set gifts for achievements, and real savings balances to VICE VERSA.

**Architecture:** Three new crew-scoped tables (places, gifts, savings_snapshots) plus two crew columns, exposed through the existing Backend interface (Supabase and demo). Pure logic lives in `src/game/` with vitest tests; screens read derived state from `World`.

**Tech Stack:** React 18, TypeScript, Vite, vitest, Supabase (Postgres + RLS + realtime), maplibre-gl.

**Spec:** `docs/superpowers/specs/2026-12-15-places-gifts-savings-design.md`

## Global Constraints

- `supabase/schema.sql` stays re-runnable (`if not exists`, `drop policy if exists`); new tables are crew-scoped by RLS, granted to `authenticated`, and added to `supabase_realtime`.
- Demo mode supports all three features with seeded examples; demo DB key changes to `vv-demo-db-v3` so old demo data reseeds.
- Existing live data is untouched; the schema is applied to the live project after tests pass.
- Place kinds exactly: `home`, `work`, `gym`, `hobby`, `food`, `other`.
- Savings account = `owner` uuid or null (null = Joint).

## Review Focus

- Achievement that unlocks and later "relocks" (streak achievements drop when a streak breaks): the gift must stay unlocked once recorded → `gifts.unlocked_at` is set the first time the recipient's app sees it unlocked; tested in Task 2.
- Savings with only one account updated, or several updates on the same day: the total uses the latest snapshot per account, ties broken by `created_at` → tested in Task 3.
- A savings history point before every account has a snapshot: accounts without a snapshot yet count as 0 → tested in Task 3.
- Setting a gift on an achievement that is already unlocked: not offered in the UI; a second gift for the same recipient + achievement replaces the first (unique key) → schema test in Task 1.
- Monthly recap in a month with no savings snapshots: the savings line is omitted, not shown as $0 → tested in Task 3.

---

### Task 1: Schema, types and both backends

**Files:**
- Modify: `supabase/schema.sql`, `supabase/test/test.sql`, `src/game/types.ts`, `src/backend/types.ts`, `src/backend/supabase.ts`, `src/backend/demo.ts`, `src/game/fixtures.ts`

**Interfaces — Produces:**
- Types in `src/game/types.ts`:
  - `PlaceKind = 'home'|'work'|'gym'|'hobby'|'food'|'other'`
  - `Place { id; crew_id; user_id; name; kind: PlaceKind; lat: number; lng: number; address: string; created_at }`
  - `Gift { id; crew_id; giver; recipient; achievement_id: string; text: string; surprise: boolean; unlocked_at: string|null; redeemed_at: string|null; created_at }`
  - `SavingsSnapshot { id; crew_id; user_id; owner: string|null; day: string; balance: number; note: string; created_at }`
  - `Crew` gains `savings_goal: number|null; savings_goal_label: string`
  - `World` gains `places: Place[]; gifts: Gift[]; savings: SavingsSnapshot[]`
- Backend methods: `addPlace(p: NewPlace)`, `updatePlace(id, patch: Partial<NewPlace>)`, `deletePlace(id)`, `setGift(g: NewGift)` (upsert on recipient+achievement_id), `deleteGift(id)`, `patchGift(id, patch: Partial<Pick<Gift,'unlocked_at'|'redeemed_at'>>)`, `addSavings(s: NewSavings)`, `deleteSavings(id)`; `updateCrew` accepts `savings_goal`, `savings_goal_label`.
  - `NewPlace = Pick<Place,'name'|'kind'|'lat'|'lng'|'address'>`, `NewGift = Pick<Gift,'recipient'|'achievement_id'|'text'|'surprise'>`, `NewSavings = Pick<SavingsSnapshot,'owner'|'day'|'balance'|'note'>`

- [ ] **Step 1: Write the failing SQL test** in `supabase/test/test.sql`: as Alex insert a place, a gift for Sam (`achievement_id 'ten'`), and a savings snapshot; assert Sam sees all three; assert the intruder sees none and cannot insert into the crew; assert a second gift for Sam/'ten' violates the unique key; assert `balance < 0` is refused; assert the realtime publication now has 10 tables.
- [ ] **Step 2: Run** `bash scripts/test-sql.sh` → FAIL (relation "places" does not exist).
- [ ] **Step 3: Add tables** `places`, `gifts` (unique `(recipient, achievement_id)`), `savings_snapshots` (`balance numeric(12,2) check (balance >= 0)`, `owner` nullable FK to profiles), crew columns `savings_goal numeric(12,2)`, `savings_goal_label text not null default ''`; add the three tables to the crew policy loop, the RLS enable list and the realtime list. Tables are created before the grants block.
- [ ] **Step 4: Run** `bash scripts/test-sql.sh` → `ALL SQL TESTS PASSED`.
- [ ] **Step 5: Types and backends.** Supabase: load the three tables (convert `balance`, `savings_goal` with `Number()`), add them to `CREW_TABLES`, `setGift` uses `upsert(..., { onConflict: 'recipient,achievement_id' })`. Demo: same methods on the local DB, `DB_KEY 'vv-demo-db-v3'`, seed 4 places (David work Flatiron, David gym, Aislinn work SoHo, Aislinn hobby pottery studio Williamsburg, home in Brooklyn), 2 gifts (David → Aislinn on 'ten' "Dinner anywhere you like", surprise false; Aislinn → David on 'streak7', surprise true), savings snapshots for Joint and both players over the last ~4 months, crew `savings_goal 20000`, label `Japan trip`. `mkWorld` gets empty arrays and the new crew fields.
- [ ] **Step 6: Run** `npx tsc -b && npx vitest run` → passes.
- [ ] **Step 7: Commit** "Schema and backends for places, gifts and savings".

### Task 2: Gift logic

**Files:** Create `src/game/gifts.ts`, test in `src/game/gifts.test.ts`

**Interfaces — Produces:**
- `giftState(g: Gift, world: World, now?: number): 'waiting'|'unlocked'|'redeemed'` — redeemed if `redeemed_at`; unlocked if `unlocked_at` or the recipient's achievement `g.achievement_id` is unlocked now; else waiting.
- `newlyUnlockedGifts(world: World, uid: string, now?: number): Gift[]` — gifts for `uid` with `unlocked_at == null` whose achievement is unlocked now.
- `giftFor(world, recipient, achievementId): Gift | undefined`

- [ ] **Step 1: Tests:** waiting gift becomes `unlocked` when the recipient completes 10 missions (`mkMission` ×10 completed); a gift with `unlocked_at` stays `unlocked` when the achievement is no longer unlocked (streak case); `redeemed_at` → `redeemed`; `newlyUnlockedGifts` returns only the recipient's gifts with no `unlocked_at`.
- [ ] **Step 2: Run** `npx vitest run src/game/gifts.test.ts` → FAIL.
- [ ] **Step 3: Implement** using `achievementsFor`.
- [ ] **Step 4: Run** → PASS. **Step 5: Commit.**

### Task 3: Savings logic

**Files:** Create `src/game/savings.ts`, test in `src/game/savings.test.ts`

**Interfaces — Produces:**
- `latestByAccount(snaps: SavingsSnapshot[], asOfDay?: string): Map<string, SavingsSnapshot>` — key `owner ?? 'joint'`; latest by `day` then `created_at`; only snapshots with `day <= asOfDay` when given.
- `savingsTotal(snaps, asOfDay?): number` (cents-rounded)
- `savingsHistory(snaps): { day: string; total: number }[]` — one point per distinct snapshot day, ascending.
- `savingsChange(snaps): { total: number; previous: number | null; change: number | null }` — previous = total as of the day before the latest snapshot day; null when there is only one day.
- `monthSavings(snaps, month: string): { end: number; change: number } | null` — null when no snapshot exists on or before the month's last day; change = end − total at the end of the previous month.
- `accountLabel(owner: string|null, world: World): string` — 'Joint' or the player's name.

- [ ] **Step 1: Tests:** two accounts, three updates (one account updated twice on the same day → later `created_at` wins), total = sum of latest; history before the second account exists counts it as 0; `savingsChange` previous/change values; `monthSavings` null for a month before any snapshot; change across two months.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS. **Step 5: Commit.**

### Task 4: My places UI

**Files:** Create `src/game/places.ts` (`PLACE_KINDS: { id: PlaceKind; label: string; icon: string }[]` with icons home→`home`, work→`briefcase`, gym→`dumbbell`, hobby→`palette`, food→`utensils`, other→`pin`; add `home`, `briefcase`, `dumbbell`, `palette` to `src/components/Icon.tsx`). Modify `src/screens/PhoneScreen.tsx` (My places section + AddPlace sheet), `src/screens/MapScreen.tsx` (place markers + popup with "Plan a mission here"), `src/screens/Composer.tsx` ("Your places" chip row in the location field), `src/styles/app.css`.

- AddPlace sheet: name input, kind chips, location: Photon search (reuse `searchPlaces` from `src/lib/mapStyle.ts`) or "Pick on map" via `pickLocation`; save calls `backend.addPlace`. Own places have delete.
- Map: places render as 26px round icons in the owner's colour under mission blips; tap → small card with name, owner name, "Plan a mission here" → `openComposer({ lat, lng, place_name: name })`.
- Composer: chips for every place (both players) set lat/lng/place_name.

- [ ] **Step 1:** Extend `scripts/e2e-demo.cjs`: open Phone → My places shows seeded places; add "Pottery class" (kind hobby) via search result or map pick; map shows a `.place-pin` count of seeded + 1; composer shows a "Your places" chip that fills the place name.
- [ ] **Step 2: Run** against the dev server → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS. **Step 5: Commit.**

### Task 5: Gifts UI

**Files:** Modify `src/screens/ProgressScreen.tsx` (Mine / partner toggle; gift line on each achievement; "Set a gift" sheet with text + Surprise switch on partner's locked achievements; edit/remove), `src/store.tsx` (in `detectEvents`, for `newlyUnlockedGifts(w, uid)`: `patchGift(id, { unlocked_at })`, queue overlay `{ kind: 'gift'; gift: Gift }`, notify the giver "🎁 <name> unlocked your gift"), `src/overlays/Overlays.tsx` (GIFT UNLOCKED overlay: achievement title, gift text, "Find it in Phone → Vouchers"), `src/screens/PhoneScreen.tsx` (unlocked gifts listed in Vouchers with "Cash in" → `patchGift(id, { redeemed_at })` + notify giver; giver sees gifts they owe under the existing owed list).

- First load never raises gift overlays: `newlyUnlockedGifts` on a first load records `unlocked_at` silently.
- Recipient's own list shows gift text, or "🎁 Gift waiting" when `surprise`.

- [ ] **Step 1:** e2e: as David set a gift on Aislinn's "Opening Scene"-style locked achievement; switch player → Aislinn sees the gift line; complete the needed mission → GIFT UNLOCKED overlay, voucher in Phone, cash in marks it redeemed.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS. **Step 5: Commit.**

### Task 6: Savings UI

**Files:** Modify `src/screens/BankScreen.tsx` (Savings card: total, change since last update, sparkline of `savingsHistory` in `#2fa8d0`, goal bar with label; "Update balance" sheet: account chips Joint / David / Aislinn, amount, date default today, note; history list with delete for own entries; goal sheet gets savings goal amount + label), `src/overlays/Overlays.tsx` (month recap line "Savings: $X (+$Y this month)" from `monthSavings`, omitted when null), `src/styles/app.css`.

- [ ] **Step 1:** e2e: Bank shows the seeded total; update Joint to a new balance → total and change update; set savings goal → bar shows.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** **Step 4: Run** → PASS. **Step 5: Commit.**

### Task 7: Ship

- [ ] Run `npx vitest run`, `bash scripts/test-sql.sh`, `npx tsc -b`, `npm run build`, `node scripts/e2e-demo.cjs`, `node scripts/check-composer.cjs`.
- [ ] Apply `supabase/schema.sql` to the live project via the Management API; verify the three tables, policies and realtime count 10.
- [ ] Deploy to Vercel; run the live two-player check (places, gift unlock, savings) with throwaway accounts, then delete them.
- [ ] Update README feature list; commit and push.
