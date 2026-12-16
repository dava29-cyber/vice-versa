# Notifications & Date Invitations Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A server-written activity feed with a bell, unread counter, categories, levels, grouping, quiet hours, lock-screen preview modes, and date invitations answered Yes/No with an animated smiley.

**Architecture:** Postgres triggers on the shared tables write `activity` rows for the partner, skipping private rows, grouping repeats. An insert or update of an activity row calls `activity_dispatch(id)`, which posts to `/api/activity` through `pg_net` when the extension and Vault secrets exist (a no-op in tests). The API applies the recipient's prefs and sends web push. The demo backend runs the same rules in TS on a diff of its local DB.

**Tech Stack:** Postgres/RLS/pg_net/Vault (Supabase Free), Vercel functions, React/TS, vitest, Playwright scripts.

**Spec:** `docs/superpowers/specs/2026-12-16-notifications-chat-design.md` (Stage 1)

## Global Constraints
- Free plans only. No new paid service.
- Production data preserved: the migration only adds.
- Rights are enforced in the DB (RLS, triggers), never only in the client.
- Every `raise exception` text is also in `errors.server` in EN/UK/RU.
- Tone rules from HANDOFF: «ты» to one person, «вы» to the couple, no gendered past tense, names undeclined, «ёлочки».
- Both themes, EN/UK/RU, 320 px without overflow.
- Levels: `important` (push, never grouped), `regular` (push, grouped 10 min), `minor` (feed only).
- Categories: `plans`, `money`, `life` (future + decisions + tasks), `memories`, `play` (missions, games, gifts, safehouse), `chat` (stage 2).
- Prefs defaults:
  - all categories on;
  - quiet hours on, 23 → 8, in `profiles.time_zone` (fallback `America/New_York`);
  - `quiet_important` false;
  - `preview` `'safe'` (modes `full | safe | hidden`).
- Feed rows are kept 90 days.

## Review Focus
1. A private row (`money_entries.private`, `owner` set on savings, goals or bills) must never produce an activity row. Covered in the Task 1 SQL tests.
2. Quiet hours across midnight and in the recipient's zone, not the server's. Example: 23→8 at 07:59 Tokyo is quiet; at 08:00 it is not. Covered in the Task 3 unit tests.
3. The partner answering an invite twice, or the creator answering their own invite, is refused. Covered in Task 1.
4. A deleted plan whose feed row is tapped shows «Уже удалено» and does not crash. Covered in Task 5 `check-activity`.
5. `safe` preview never shows a `$` amount or message text. `hidden` shows only the app name line. Covered in Task 3.

---

### Task 1: Database — activity, prefs, invites, triggers

**Files:**
- Create: `supabase/migrations/2026-12-18-activity.sql` (begin/commit; the same block is appended to `supabase/schema.sql`)
- Modify: `supabase/test/test.sql`, `scripts/test-sql-upgrade.sh` (add the migration to the default list; assert the old tables' md5 are unchanged and that `activity` is empty after the upgrade)

**Interfaces — Produces:**
- `public.activity`:
  - `id uuid pk`, `crew_id`, `recipient uuid`, `actor uuid`;
  - `kind text`, `category text`, `level text`;
  - `ref_table text`, `ref_id uuid`, `data jsonb`;
  - `group_key text null`, `count int default 1`;
  - `created_at`, `updated_at`, `read_at timestamptz null`.
  - RLS: select and update `where recipient = auth.uid()`.
  - The update trigger lets a client change only `read_at` (`vv_trusted()` bypass).
  - No insert or delete for clients.
  - Added to realtime.
- `public.notification_prefs`:
  - `user_id pk`, `off text[] default '{}'`;
  - `quiet bool default true`, `quiet_from smallint default 23`, `quiet_to smallint default 8`;
  - `quiet_important bool default false`;
  - `preview text default 'safe' check in ('full','safe','hidden')`.
  - Owner-only RLS for all commands.
- `events` gains:
  - `invitee uuid null`;
  - `invite text null check in ('pending','yes','no')`;
  - `invite_note text not null default '' check len ≤ 140`;
  - `answered_at timestamptz`.
- Guard `events_invite_guard`:
  - `invitee` must be the creator's partner;
  - `invite` may go `pending → yes|no` only by `invitee` (it sets `answered_at`);
  - the creator may clear a pending invite (`invite = null`);
  - an answered invite is final.
- `activity_add(crew, recipient, actor, kind, category, level, ref_table, ref_id, data, group_key)` (security definer, execute revoked from clients):
  - returns early when recipient is null or equals actor;
  - if an unread row with the same non-null `group_key` and recipient has `updated_at > now() - 10 min`, it updates `count = count + 1`, `data`, `updated_at`;
  - otherwise it inserts.
- `activity_dispatch(id uuid)`: if `pg_net` is installed and Vault has `vv_activity_url` and `vv_activity_secret`, it calls `net.http_post(url, jsonb_build_object('id', id), headers x-vv-secret)` through dynamic SQL; otherwise it does nothing. Called by an after-insert/update trigger on `activity` when `level <> 'minor'`.
- `activity_prune()` deletes rows older than 90 days. Callable by the service role only.
- Triggers. Recipient = the other crew member. Actor = `auth.uid()` or the row's author. Kind → category/level:

  | Source | Kind | Category | Level |
  |---|---|---|---|
  | events insert | `plan.added` | plans | regular |
  | events insert with `invite='pending'` | `date.invited` | plans | important |
  | events update day/at_time | `plan.moved` | plans | important if old or new day ∈ {today, tomorrow} in the recipient's zone, else regular |
  | events update title/note/place | `plan.edited` | plans | minor |
  | events invite → yes/no | `date.yes` / `date.no` (recipient = creator) | plans | important |
  | events delete | `plan.cancelled` | plans | important if the day ∈ {today, tomorrow}, else regular |
  | savings_snapshots insert/update balance, `owner is null` only | `savings.updated` | money | regular |
  | savings_goals insert, owner null | `goal.added` | money | regular |
  | savings_goals `done_at` set, owner null | `goal.done` | money | regular |
  | goal_moves insert on a goal with owner null | `goal.moved` | money | regular |
  | recurring insert, owner null | `bill.added` | money | regular |
  | future_goals insert / done_at set / other update | `future.added` / `future.done` / `future.edited` | life | regular / regular / minor |
  | decisions insert / decided_at set / partner added to `answered` | `decision.added` / `decision.made` / `decision.answered` | life | regular |
  | tasks: assignee becomes the partner | `task.assigned` | life | regular |
  | tasks: done_at set by someone other than the creator | `task.done` | life | minor |
  | memories insert / update | `memory.added` / `memory.edited` | memories | regular / minor |
  | room_items insert | `safehouse.added` | play | regular |
  | missions insert, assignee = partner, not a locked secret | `mission.new` | play | important |
  | game_matches insert | `game.invited` | play | regular |

  - The savings `data` holds `{balance, delta}`. `delta` is the balance minus the previous snapshot of the shared account (null if none).
  - Group keys:
    - `plan:<id>` for edited and regular moves;
    - `savings` for savings updates;
    - `goal:<id>` for moves;
    - `future:<id>` and `memory:<id>` for edits;
    - null for important kinds.
  - Fixture writes stay wrapped in `vv.trusted`, as in the existing tests.

- [ ] **Step 1: SQL tests first** (new section `-- activity` in `supabase/test/test.sql`, using the existing Alex/Sam crew):
  - Alex adds a plan → Sam has one `plan.added`; Alex has none.
  - A foreign crew sees 0 rows.
  - Alex edits the title 3× → Sam has one `plan.edited` row with `count = 3`.
  - Alex adds a `private` money entry and a savings snapshot with `owner = Alex` → no activity.
  - A shared snapshot 7800 → 8200 → `data->>'delta' = '400'`.
  - Sam can't insert into activity (`42501`); Sam can't change `kind`; Sam can set `read_at`.
  - Sam can't read Alex's prefs.
  - Invite:
    - the creator answering → error;
    - Sam answers `yes` → Alex gets `date.yes`;
    - a second answer → error;
    - an invitee outside the crew → error.
  - `activity_dispatch` runs without `pg_net` (no error).
  - Deleting a plan for tomorrow (recipient zone) → `plan.cancelled` level `important`.
- [ ] **Step 2:** Run `bash scripts/test-sql.sh`. Expected: fails at the new section (relation "activity" does not exist).
- [ ] **Step 3:** Write the migration and the schema block. Add the new exception texts to `errors.server` in EN/UK/RU.
- [ ] **Step 4:** Run `bash scripts/test-sql.sh` and `MIGRATIONS=1 bash scripts/test-sql-upgrade.sh`. Expected: `ALL SQL TESTS PASSED` and the upgrade PASSED. Then run the schema-diff parity (scratchpad `schema-diff.sh` with the new migration added). Expected: dumps identical.
- [ ] **Step 5:** Commit.

### Task 2: Shared client rules and the demo backend

**Files:**
- Create: `src/game/activity.ts`, `src/game/activity.test.ts`
- Modify: `src/game/types.ts`, `src/backend/types.ts`, `src/backend/demo.ts`, `src/backend/supabase.ts`

**Interfaces — Produces:**
- Types `ActivityKind` (the union of the kinds above), `Activity` (the columns above), `NotificationPrefs` (the columns above minus `user_id`), `InviteState = 'pending' | 'yes' | 'no'`.
- `CalEvent` gains `invitee?`, `invite?`, `invite_note?`, `answered_at?`.
- `World` gains `activity: Activity[]`: mine, newest first, ≤ 200.
- `KIND_META: Record<ActivityKind, { category: Category; level: Level }>`, the same table as Task 1.
- `activityFromChange(table: string, before: Row | null, after: Row | null, ctx: { crew: Crew; profiles: Profile[]; actor: string; now: Date }): NewActivity[]`. It mirrors the SQL rules for the demo.
- `addActivity(list: Activity[], a: NewActivity, now: Date): Activity[]` does the grouping, the same 10-minute rule.
- `unreadCount(list: Activity[]): number`.
- Backend additions:
  - `markActivityRead(ids: string[] | 'all'): Promise<void>`;
  - `getNotificationPrefs(): Promise<NotificationPrefs>` (defaults when no row);
  - `saveNotificationPrefs(p: NotificationPrefs): Promise<void>` (upsert);
  - `answerInvite(eventId: string, yes: boolean, note?: string): Promise<void>`;
  - `NewEvent` gains `invitee?: string | null`.
- The demo `write(fn)` snapshots the DB before `fn`, diffs the tables listed in Task 1 by id, feeds each change to `activityFromChange` and appends with `addActivity`.
- The demo stores `activity` and `prefs` per player in the same DB object.

- [ ] **Step 1:** Tests in `activity.test.ts`:
  - `KIND_META['date.invited']` is `{plans, important}`;
  - a plan moved to tomorrow is important and one moved to next week is regular;
  - a private money entry and a personal goal → `[]`;
  - three edits within 10 min → one row with count 3;
  - an edit 11 min later → a new row;
  - the actor never receives;
  - savings delta `7800 → 8200 = 400`;
  - `unreadCount` ignores read rows.
- [ ] **Step 2:** Run `npx vitest run src/game/activity.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement the module, the backend methods (supabase: `activity` select ordered by `updated_at desc` limit 200 in `load`; `read_at` update; prefs upsert; `answerInvite` as an update of `invite`/`invite_note`), and the demo diff hook.
- [ ] **Step 4:** Run `npx vitest run` and `npx tsc -b`. Expected: all pass, no type errors.
- [ ] **Step 5:** Commit.

### Task 3: Push from the server

**Files:**
- Create: `api/activity.ts`, `api/_lib/activityPush.ts`, `api/_lib/activityPush.test.ts`
- Modify: `api/notify.ts` (accepts an optional `category`, applies the recipient's prefs), `src/backend/supabase.ts`, `src/store.tsx` (`notify` passes the category; the remaining client pushes use `play`)

**Interfaces — Produces:**
- `isQuiet(p: NotificationPrefs, now: Date, tz: string): boolean`. Hours `[from, to)` in `tz`; handles wrap past midnight.
- `shouldPush(p, level, category, now, tz): boolean`:
  - false for `minor`;
  - false if the category is in `off`;
  - false if quiet, unless `level === 'important' && p.quiet_important`.
- `activityPushText(lang: Lang, preview: Preview, a: { kind, data, actorName, count }): { title: string; body: string }`. The texts live here in EN/UK/RU, by the HANDOFF tone rules.
  - `full` includes amounts, titles and times.
  - `safe` has the name and what happened, never a `$` amount and never message text.
  - `hidden` returns `{ title: 'VICE VERSA', body: <"Something new" in lang> }`.
- `POST /api/activity {id}`:
  - 401 unless `x-vv-secret` equals `CRON_SECRET`;
  - loads the row, the recipient profile (`locale`, `time_zone`) and prefs with the admin client;
  - `shouldPush` → `pushToUser(admin, recipient, {title, body, url, tag: group_key ?? id})`;
  - url per `ref_table` (for example `/?tab=jobs&plan=<id>`).

- [ ] **Step 1:** Tests:
  - `isQuiet` 23→8: true at 23:00 and 07:59 and false at 08:00 in `Asia/Tokyo`, using a fixed UTC instant;
  - `isQuiet` false when `quiet = false`;
  - `shouldPush` false for minor, for an off category, and for quiet regular; true for quiet important with `quiet_important`;
  - `safe` `savings.updated` in en/uk/ru contains no `$` and no digits of the balance;
  - `full` contains `$8,200` (en);
  - `hidden` body is the same for every kind.
- [ ] **Step 2:** Run `npx vitest run api/_lib/activityPush.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Then remove the client `s.notify` calls that the triggers now cover: CalendarView `planAdded`, PlanView `todoAdded`, FutureView ×2, DecisionCenter ×3, Memories, Safehouse. Keep the missions, gifts and arcade calls, with category `play`.
- [ ] **Step 4:** Run `npx vitest run`, `(cd api && npx tsc -p .)` and `npx tsc -b`. Expected: green.
- [ ] **Step 5:** Commit.

### Task 4: Bell, feed and settings UI

**Files:**
- Create: `src/components/Bell.tsx`, `src/screens/ActivitySheet.tsx`, `src/screens/NotifySettings.tsx`, `scripts/check-activity.cjs`
- Modify: `src/App.tsx` (bell top-right on every tab, hidden while picking or with overlays, like `LocationAsk`), `src/store.tsx` (`openActivity`, `unread`), `src/screens/PhoneScreen.tsx` (a «Уведомления» row in settings opens `NotifySettings`), `src/styles/app.css`, `src/i18n/{en,uk,ru}.ts` (`activity.*`: one feed line per kind with `{name}`/`{title}`/`{when}`/`{amount}`/`{count}`; the sections New/Today/Earlier; markAll; gone «Уже удалено»; settings labels; category names)

**Interfaces:**
- Consumes the Task 2 world and backend methods.
- Bell:
  - `button.bell[aria-label]` with `.bell-badge` showing `unread`, capped at `9+`, and hidden at 0.
  - Opening the sheet marks the visible rows read after 1 s.
- Feed rows: `.act-row[data-kind][data-unread]`. Tapping one navigates to the object. A missing object shows the toast `activity.gone`.
- Settings use `.toggle-row[role=switch]` per category, quiet hours (two hour selects), the `quiet_important` switch, and three `.level-card[data-preview]` for the preview mode.

- [ ] **Step 1:** Write `scripts/check-activity.cjs` (demo, two partners, `BASE_URL`):
  - David adds a plan, then switches to Aislinn → the badge shows 1, the sheet has `.act-row[data-kind="plan.added"][data-unread="true"]`;
  - after it is opened, the badge is gone;
  - David edits the plan 3× → one row ×3;
  - David deletes the plan → tapping the old row shows the gone toast without page errors;
  - David adds a private money entry → no new row for Aislinn;
  - the settings toggles persist across a reload;
  - no horizontal overflow at 320 px;
  - Russian labels.
- [ ] **Step 2:** Run it against the preview build. Expected: fails (no `.bell`).
- [ ] **Step 3:** Implement the UI and the i18n strings.
- [ ] **Step 4:** Run `npm run build`, then `check-activity.cjs` → `ALL OK`, then `check-i18n` (en,uk,ru,xx at 320/375, then `THEME=light`) → clean.
- [ ] **Step 5:** Commit.

### Task 5: Date invitations and the smiley

**Files:**
- Create: `src/components/Mood.tsx` (SVG face, `happy | sad`, ~1.5 s CSS animation; with `prefers-reduced-motion` it is static; tap closes)
- Modify:
  - `src/screens/CalendarView.tsx`: «Пригласить {name}» toggle on a new plan when there is a partner; an invite chip on the plan; Yes/No for the invitee; an optional note on No; the creator can cancel while pending;
  - `ActivitySheet.tsx`: `date.invited` rows have inline Yes/No;
  - `src/store.tsx`: shows Mood once per answer. It fires when the invitee answers on this phone, and when this phone sees its own invite turn yes/no; seen answers are kept in `localStorage vv-mood-seen`;
  - i18n;
  - `scripts/check-activity.cjs`.

- [ ] **Step 1:** Extend `check-activity.cjs`:
  - David invites (`.invite-toggle`) → Aislinn's feed row has `.invite-yes` and `.invite-no`;
  - No + note → `.mood[data-mood="sad"]` is shown to Aislinn;
  - switching to David → `.mood[data-mood="sad"]` once, and not again after a reload;
  - a second invite answered Yes → `happy` for both;
  - the creator sees no Yes/No on their own invite.
- [ ] **Step 2:** Run it. Expected: fails at `.invite-toggle`.
- [ ] **Step 3:** Implement.
- [ ] **Step 4:** Run `check-activity.cjs` → `ALL OK`, then `check-calendar`, `check-today`, `e2e-features`, `check-theme` → all pass, then `check-i18n` (both themes) → clean.
- [ ] **Step 5:** Commit.

### Task 6: Docs and preview
- [ ] Add a HANDOFF section «Уведомления и приглашения». It covers:
  - what triggers what;
  - where the files live;
  - the rollout:
    1. back up;
    2. apply the migration;
    3. `create extension if not exists pg_net`;
    4. Vault secrets `vv_activity_url` = `https://vice-versa-lovat.vercel.app/api/activity` and `vv_activity_secret` = `CRON_SECRET`, inserted with `vault.create_secret`; the value is read from `.secrets/vercel-secrets.txt` and never printed;
    5. deploy;
    6. smoke.
- [ ] Add `activity_prune()` to the daily cron (`api/cron.ts`, admin client rpc).
- [ ] ROADMAP: notifications done (on preview).
- [ ] Run the full suite: vitest, tsc, API tsc, test-sql, the upgrade test, build.
- [ ] Deploy a preview and check READY with target null. Commit and push the `notify` branch.
- [ ] Production rollout only after the owner approves the preview.
