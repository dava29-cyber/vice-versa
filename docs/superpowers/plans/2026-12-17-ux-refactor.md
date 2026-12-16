# UX Refactor Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** One coherent, premium Vice Versa. A token-based design system applied first to Phone, Settings, Map and Chat (the preview), then to every other screen.

**Architecture:**
- New CSS tokens (`src/styles/tokens.css`) and a few primitives (`src/components/ui.tsx`, `src/components/GameCash.tsx`) carry the system.
- Screens are migrated onto them in place. Logic, backends and data stay.
- Hub icons are rendered by the existing voxel engine.
- A browser check, `scripts/check-design.cjs`, enforces the system's measurable rules (type sizes, radii, tap targets, overflow) on every migrated screen, in both themes.

**Tech Stack:** React/TS/Vite, plain CSS with custom properties, MapLibre, vitest, Playwright scripts.

**Spec:** `docs/superpowers/specs/2026-12-17-ux-refactor-design.md` (audit: `docs/design/ux-audit.md`)

## Global Constraints
- **Branch and release:**
  - Work in branch `ux-refactor`.
  - Release order: Phase 1 preview → owner OK → Phase 2 → preview → owner OK → prod.
  - No change to the DB schema or the real data.
  - No paid services, no new runtime dependency.
- **Type scale** (px):
  - 12 (label), 14 (meta), 16 (body), 20 (title), 28 (display), 40 (screen), 56 (hero);
  - nothing under 12 px;
  - exempt: the map's own labels, the canvas or voxel art, the arcade game boards.
- **Radii:** 12, 20, 999, 50 %. Tags inside rows may use 8.
- **Tap targets:** at least 44 × 44 for buttons, links and inputs, and at least 8 px apart. Exempt: inline text links, map markers (hit area ≥ 44 through padding).
- **Spacing:** 4 / 8 / 12 / 16 / 20 / 24 / 32. The screen gutter is 16.
- **Gradient budget:** `--sunset` only on the primary action, XP/progress fills and the rank title.
- **Money:**
  - Game cash is always `GameCash`: a coin mark, gold `--game-cash`, `$`.
  - Real money never shows a coin.
- **Copy:**
  - Every new string goes in `en.ts`, `uk.ts` and `ru.ts`, following the HANDOFF tone rules («ты», no gendered past tense, «ёлочки»).
  - Anton is for titles only; condensed caps for labels, tabs and chips; body text in sentence case.
- **Layout:**
  - Both themes and EN/UK/RU, at 320, 375 and 390 px, with no horizontal overflow.
  - `prefers-reduced-motion` turns motion into a fade.
- **Tests:** every existing check keeps passing:
  - vitest and API tests;
  - SQL tests;
  - the browser `check-*` and `e2e-*` scripts.
  - A selector changed in a check needs a ledgered ruling.

## Review Focus
1. **Long names and Russian/Ukrainian text in the new compact hub tiles, settings rows and map cards.** The text wraps or ellipsizes, never overflows. Test: `check-design` runs UK and RU at 320 px (Tasks 3, 4, 5).
2. **A function that moved** (settings out of Phone, places and rewards into sheets) stays reachable in at most two taps from where it was. Test: `check-hub` and `check-settings` open each of them (Tasks 3, 4).
3. **Day theme contrast** of the new surfaces, the outgoing bubble and the game cash gold on white: text contrast ≥ 4.5:1. Test: `check-design` computes the contrast of body text against its background (Task 1).
4. **A partner with no photo, or a photo that fails to load.** Fall back to the letter with the colour ring everywhere, with no broken image. Test: `check-settings` removes the photo and the map shows the letter (Task 8).
5. **The keyboard on iPhone in the chat.** The composer stays above it and the last message stays visible. Test: `check-chat` shrinks `visualViewport` (emulated with the viewport size) and asserts the composer is inside it and the list is scrolled to the end (Task 6). The real iOS keyboard is checked by the owner.

---

## Phase 1 — the preview

### Task 1: Tokens, primitives and the design check

**Files:**
- Create:
  - `src/styles/tokens.css`
  - `src/components/ui.tsx`
  - `src/components/GameCash.tsx`
  - `scripts/check-design.cjs`
  - `docs/design/system.md`
- Modify:
  - `src/main.tsx` (import tokens before `base.css`)
  - `src/styles/base.css`, `src/styles/app.css` (buttons, icon buttons, sheets, section labels, `.cash`)

**Interfaces — Produces:**
- **Tokens:**
  - type: `--t-label` `--t-meta` `--t-body` `--t-title` `--t-display` `--t-screen` `--t-hero`;
  - spacing: `--s-1..--s-8` (4, 8, 12, 16, 20, 24, 32);
  - radii: `--r-s` (12), `--r-m` (20), `--r-pill` (999);
  - surfaces and lines: `--surface-1`, `--surface-2`, `--hairline`;
  - money and accent: `--game-cash`, `--money-in`, `--money-out`, `--accent`;
  - chat bubbles: `--bubble-out`, `--bubble-out-text`, `--bubble-in`;
  - motion: `--ease-out` (cubic-bezier(.2, .8, .2, 1)), `--dur-press` (120ms), `--dur-sheet` (280ms), `--dur-push` (260ms).
  - All tokens get Night values in `:root` and Day values in `:root[data-theme="light"]`.
- **Primitives in `ui.tsx`:**
  - `ScreenHeader({ title, eyebrow?, actions? })` → `.screen-head`;
  - `PushHeader({ title, onBack, actions? })` → `.push-head`;
  - `Group({ label?, children, footer? })` → `.group-label` + `.group`;
  - `Row({ icon?, title, detail?, value?, onClick?, chevron?, control?, tone? })` → `.row-item` (min-height 52);
  - `IconButton({ icon, label, onClick, badge?, size? })` → `.icon-btn`, 44 hit area;
  - `EmptyState({ art?, text, action? })` → `.empty-state`.
- **`GameCash`:** `GameCash({ n, size?, sign? })` → `<span class="game-cash">` with a coin svg + `formatCash(n)`. `sign: '+'` renders `+$250`.
- **`check-design.cjs`:**
  - Env: `BASE_URL`, `SCREENS` (comma list of `phone|settings|map|chat|jobs|bank|progress`), `LANGS`, `THEMES`, `WIDTHS`.
  - It opens each combination and reports violations of the type scale, radii, tap targets, horizontal overflow and Day contrast.
  - It exits 1 on any violation. It prints `ALL DESIGN CHECKS PASSED`.

- [ ] **Step 1:** Write `check-design.cjs` with the rules from Global Constraints. Scope the rules to `.app` and skip the exempt selectors: `.maplibregl-*`, `canvas`, `.arcade`, `.blip-label`, `.ov`, `.intro`.
- [ ] **Step 2:** Run `SCREENS=phone,settings,map,chat THEMES=dark,light LANGS=en WIDTHS=390 node scripts/check-design.cjs`. Expected: FAIL, with violations listed (today's 10/11 px labels, 34 px buttons; settings missing).
- [ ] **Step 3:** Add `tokens.css`, the primitives, `GameCash` and the shared CSS. Re-base `.btn`, `.icon-btn`, `.section-title` and the sheet close button on the tokens. Make the `.cash` class render through `GameCash` where it shows game cash.
- [ ] **Step 4:** Write `docs/design/system.md`. It records:
  - the tokens with their Night and Day values;
  - when to use a group or a card;
  - buttons, headers, sheets and motion;
  - states and copy rules;
  - the voxel icon rules;
  - a do/don't list with the audit's examples.
- [ ] **Step 5:** `npx tsc -b && npx vitest run` → pass; `npm run build` → ok. Commit: "Design system: tokens, primitives, game cash in gold, design check".

### Task 2: Voxel hub icons

**Files:**
- Create: `src/art/hubIcons.ts`
- Test: `scripts/check-hub.cjs` (created here, extended in Task 3)

**Interfaces:**
- Consumes: `Scene`, `render` from `src/art/voxel.ts` (as `gameThumb` does).
- Produces:
  - `type HubKind = 'safehouse' | 'arcade' | 'memories' | 'decide' | 'planner' | 'future'`;
  - `hubIcon(kind: HubKind): string`, a PNG data URL cached per kind. It sits on a 12 × 12 base tile with one coloured neon light; T = 4 px; transparent background.

- [ ] **Step 1:** In `check-hub.cjs`, open `/?demo&tab=phone` and evaluate `import('/src/art/hubIcons.ts')`. In the built preview, read instead the six `img.hub-art` on Phone (after Task 3). Assert each image has a natural width of at least 96 and at least 30 % non-transparent pixels. Until Task 3 the assertion fails.
- [ ] **Step 2:** Implement the six scenes:
  - safehouse: a two-floor block with lit windows and a pink neon sign;
  - arcade: a cabinet with a teal screen;
  - memories: three tilted photos with a sunset;
  - decide: gold scales;
  - planner: a clipboard with a calendar grid and a pink pin;
  - future: a small plane over a runway light.
  - Same base tile and lighting for all six.
- [ ] **Step 3:** Render all six to `docs/design/hub-icons.png` with a one-off Playwright script. Look at it, iterate until they read as one family, then commit: "Voxel hub icons".

### Task 3: Phone hub

**Files:**
- Modify: `src/screens/PhoneScreen.tsx`, `src/styles/app.css`
- Create: `src/screens/phone/PlacesSheet.tsx`, `src/screens/phone/RewardsSheet.tsx`
- Modify: i18n (`phone.hub.*`, `phone.places*`, `phone.rewards*`)
- Test: `scripts/check-hub.cjs`

**Interfaces:**
- Consumes: Task 1 primitives, `hubIcon`, `GameCash`; existing openers:
  - `s.openSafehouse(true)`;
  - `s.openArcade({ view: 'hub' })`;
  - `s.openMemories({})`;
  - `s.go('/?tab=phone&decide')` (existing decide route);
  - `s.go('/?tab=jobs&plan')`;
  - `s.go('/?tab=progress&future')`.
- Produces:
  - `.hub-grid` with `.hub-tile[data-hub=<HubKind>]` (each with `img.hub-art`, a title, `.hub-status`, an optional `.hub-badge`);
  - `.phone-gear` (opens Settings, Task 4);
  - `.phone-places` and `.phone-rewards` rows that open `PlacesSheet` and `RewardsSheet`.

- [ ] **Step 1:** Extend `check-hub.cjs` (demo, 390 × 664, Night and Day):
  - Phone's scroll height is at most 1.6 × the viewport;
  - six tiles; each tile opens its target (`.safehouse`, `.arcade`, `.memories`, `.decide`, the plan view, the future view);
  - there is no `.settings` content on Phone, and `.phone-gear` exists;
  - Places: Office can be edited and deleted from `PlacesSheet` (as before, with `s.editPlace`);
  - Rewards: the shop buy, cash-in of a voucher and the gift rows are present in `RewardsSheet`;
  - the "Needs you" rows still route as before.
- [ ] **Step 2:** Run it. Expected: FAIL.
- [ ] **Step 3:** Implement the hub as in the spec:
  - header: status line + chat + bell + gear;
  - compact player card;
  - Today group: next item, dailies, "Needs you";
  - the shared goal line;
  - the 2 × 3 grid;
  - rows for places and rewards.
  - Move the places list and the shop/vouchers/gifts unchanged into the two sheets.
- [ ] **Step 4:** Run `check-hub`, `e2e-features`, `check-safehouse`, `check-today`, `check-v11` and `check-design SCREENS=phone` (EN/UK/RU, 320/390, both themes). Update the moved selectors in older checks, with a ruling for each. Expected: all pass.
- [ ] **Step 5:** Take screenshots, review them, iterate. Commit: "Phone: an in-game phone hub".

### Task 4: Settings screen

**Files:**
- Create: `src/screens/Settings.tsx`
- Modify:
  - `src/store.tsx` (`settingsOpen`, `openSettings`, `?settings` in `go()` and the initial URL);
  - `src/App.tsx`;
  - `src/screens/PhoneScreen.tsx` (remove the settings block);
  - `PrivacySheet`, `NotifySettings` (usable as pushed pages);
  - i18n;
  - CSS.
- Create: `src/lib/chatWallpaper.ts` + `src/lib/chatWallpaper.test.ts`
- Test: `scripts/check-settings.cjs`

**Interfaces:**
- Produces:
  - `s.settingsOpen: boolean`, `s.openSettings(open: boolean)`;
  - `.settings` (full screen, z-index 36 like chat), with `.settings-group[data-group=profile|couple|notify|privacy|appearance|language|data]`;
  - `useChatWallpaper(): [on: boolean, set: (on: boolean) => void]`, stored in localStorage `vv-chat-wall` ('0' = off; on by default).

- [ ] **Step 1:** Unit test: `readWallpaper(null) === true`, `readWallpaper('0') === false`, `readWallpaper('1') === true`. Run it → FAIL; implement; → PASS.
- [ ] **Step 2:** Write `check-settings.cjs`:
  - the gear opens Settings; all seven groups are present;
  - theme Day → `data-theme="light"`; language RU → the header is in Russian;
  - the notifications row opens the notification settings (`.notify-cat` present);
  - privacy opens (`.privacy` present); export downloads a JSON;
  - the wallpaper switch flips `vv-chat-wall`;
  - couple: the crew name can be edited and is saved;
  - profile: the name can be edited; "Change photo" uploads a JPEG; "Remove photo" clears `avatar_path`;
  - Back returns to Phone; Escape closes.
  - Run → FAIL.
- [ ] **Step 3:** Implement Settings with `PushHeader`, `Group` and `Row`. Reuse the existing pieces:
  - the profile fields from the character sheet;
  - the crew form;
  - `NotifySettings` and `PrivacySheet` content, rendered as pushed sub-pages inside Settings;
  - the theme and language pickers;
  - the sound switch;
  - demo switch/reset or sign out;
  - export and delete account (from privacy).
- [ ] **Step 4:** Run `check-settings`, `check-privacy`, `check-theme`, `check-activity` and `check-design SCREENS=settings` (all languages, widths and themes). Expected: pass. Commit: "Settings: one screen, seven groups".

### Task 5: Map

**Files:**
- Modify: `src/lib/mapStyle.ts`, `src/lib/mapStyle.test.ts`, `src/screens/MapScreen.tsx`, CSS

**Interfaces:**
- Produces:
  - road paint: Night `minor` `#2e2858` at opacity 0.55, `path` at 0.4, `secondary` at 0.7;
  - Day: `minor` `#e6def2`, `secondary` `#d9c8ee`;
  - motorway and major unchanged;
  - `.map-controls` (bottom-right cluster: safehouse, locate, memory lane), positioned above the card strip;
  - `.hud-top` keeps the player card + chat + bell.

- [ ] **Step 1:** In `mapStyle.test.ts`, assert:
  - the minor-road opacity is below the secondary, which is below the major's;
  - the Night `minor` colour has luminance below 0.05;
  - Run → FAIL.
- [ ] **Step 2:** Implement the paint values; the test → PASS.
- [ ] **Step 3:** In the browser part of `check-hub.cjs` (or a new `check-map.cjs`):
  - the three controls have their top ≥ 55 % of the viewport height and are all ≥ 44 px;
  - the place card and mission card fit within the viewport width at 320 px;
  - a selected place shows the card with "Plan here" and (after Task 7) "Share".
  - Run → FAIL; move the controls and compact the demo pill and attribution; → PASS.
- [ ] **Step 4:** Run `check-intro-map`, `check-memories` (memory lane), `e2e-features` and `check-design SCREENS=map`. Screenshots in both themes; iterate. Commit: "Map: quieter streets, controls under the thumb".

### Task 6: Chat refinement and wallpaper

**Files:**
- Modify: `src/styles/app.css` (the chat section), `src/screens/Chat.tsx`, `src/screens/chat/Bubble.tsx`, `src/screens/chat/Composer.tsx`
- Test: `scripts/check-chat.cjs`

**Interfaces:**
- Consumes: `useChatWallpaper` (Task 4), tokens `--bubble-out`, `--bubble-out-text`, `--bubble-in`.
- Produces:
  - `.chat[data-wall="on|off"]`;
  - the bubble gap rule: same-run gap 2 px, new-run gap 12 px.

- [ ] **Step 1:** Add to `check-chat.cjs`:
  - an outgoing bubble's computed background-image is `none`, or a gradient whose two stops differ by less than 12 % in lightness;
  - a photo bubble has a border width of 0;
  - the gap between two messages in a run is ≤ 4 px and between runs ≥ 10 px;
  - with the wallpaper on, `.chat[data-wall="on"]`;
  - after resizing the viewport height to 400 (keyboard emulation), the `.chat-composer` bottom is ≤ 400 and the last bubble is visible.
  - Run → FAIL.
- [ ] **Step 2:** Implement:
  - the bubble colours;
  - borderless photos with the time over a scrim;
  - spacing by run;
  - quiet day pills;
  - the wallpaper, as an inline SVG pattern of a pixel skyline and stars at about 4 % ink (no image request);
  - `visualViewport` resize handling: set `--vvh` on `.chat` and scroll to the end if the list was at the bottom.
- [ ] **Step 3:** Run `check-chat` and `check-design SCREENS=chat`. Screenshots in both themes; iterate. Commit: "Chat: calmer bubbles, borderless photos, wallpaper, keyboard".

### Task 7: Chat live cards and Share to chat (chat plan Tasks 6–7)

**Files:** as in `docs/superpowers/plans/2026-12-17-chat.md`, Task 6:
- Create: `src/screens/chat/Card.tsx`, `src/components/ShareToChat.tsx`
- Modify:
  - the entry points: EventSheet, MissionSheet, PlaceSheet + the map place card, Memories item, arcade match, Phone gifts (now `RewardsSheet`), bank goal sheet (shared goals only), DecisionCenter detail, FutureView goal sheet;
  - the store's `go()` handling of `place=`, `memory=` and `day=`;
  - `JobsScreen`/`CalendarView` reacting to `navKey`;
  - the toast action;
  - `Confirm` (`input.className`);
  - i18n; CSS.
- Also: `exportMine` includes my chat messages. Fetch them through `backend.chatPage` in pages (the chat is not in `world`); `PrivacySheet` export becomes async.

**Interfaces:** exactly as the chat plan's Task 6 Interfaces block (`ShareToChat({ type, id, title })`, `Card({ m })`, `.chat-card[data-type]`, `.chat-card.gone`, `.card-accept`, `.card-open`, `.share-chat`, `.share-caption`). Plus:
- `Toast.action?: { label: string; run: () => void }`, rendered as `.toast-action`;
- `toast(text, tone?, action?)`.

- [ ] **Step 1:** Extend `check-chat.cjs` with the six scenarios of the chat plan's Task 6 Step 1:
  - a calendar invite shows as a card in both chats;
  - «Не могу» with a note in the card → the sad face → the answer line in both chats;
  - share Office with a caption → «Открыть» opens the map on it;
  - an offered mission (test fixture: set "Rooftop Rendezvous" to `offered` in the demo db) → «Принять» → active;
  - a private goal has no share button;
  - a shared plan is deleted → «Это уже удалено».
  - Plus: the export JSON contains `chat_messages` with my messages only.
  - Run → FAIL.
- [ ] **Step 2:** Implement in the new system's style.
- [ ] **Step 3:** Run `check-chat`, `check-calendar`, `check-activity`, `check-memories`, `check-decide`, `check-future`, `check-safehouse`, `check-privacy` and `e2e-features`. Expected: pass. Commit: "Chat: live cards and share to chat; chat in my data export". Mark chat plan Tasks 6–7 complete in its ledger.

### Task 8: Profile photos everywhere

**Files:** `src/components/Avatar.tsx`, `src/screens/Settings.tsx` (profile group), CSS; check in `check-settings.cjs`

**Interfaces:**
- Consumes: `PhotoInput` (`maxDim` 512), `backend.updateProfile({ avatar_path })`, `Photo`.
- Produces: `Avatar` falls back to the letter when the image fails (`onError` → `failed` state); `.avatar[data-photo="true|false"]`.

- [ ] **Step 1:** In `check-settings.cjs`:
  - after "Change photo", `.avatar[data-photo="true"]` shows on the Phone player card, the map player marker, the chat header (partner side: switch to A and check D's photo), the feed row and the Stats head-to-head;
  - after "Remove photo", all of them show the letter;
  - a `demo:` path that cannot load shows the letter.
  - Run → FAIL where any place lacks it.
- [ ] **Step 2:** Implement the fallback and any missing `Avatar` use. Run → PASS. Commit: "Profile photos: change, remove, shown everywhere".

### Task 9: Preview

- [ ] **Step 1:** Run the full regression:
  - `npx tsc -b`, `npx vitest run`, the API tests;
  - `bash scripts/test-sql.sh`;
  - every `scripts/check-*.cjs` and `e2e-*.cjs` against the local build;
  - `LANGS=en,uk,ru WIDTHS=320,375 node scripts/check-i18n.cjs`;
  - `check-design` for the four screens × 3 languages × 2 themes × 320/390.
  - Expected: all pass.
- [ ] **Step 2:** Take a screenshot set at deviceScaleFactor 2: Phone, Settings, Map, Chat (with a card) × Night/Day, and Phone in RU at 320. Assemble a before/after sheet in `docs/design/preview/`.
- [ ] **Step 3:** Preview deploy: `vercel deploy` (not `--prod`). Send the link and the screenshots. **Stop for the owner's OK** before Phase 2.

## Phase 2 — after the owner's OK

### Task 10: Bank
- **Files:** `src/screens/BankScreen.tsx`, `src/screens/bank/*.tsx`, CSS.
- **Interfaces:** `ScreenHeader`, `Group`, `Row`.
- **Test:** `check-finance`, `check-design SCREENS=bank`.
- **Changes:**
  - the header becomes `ScreenHeader` (title "Bank", eyebrow "Real-life money");
  - the day card stays;
  - "I made / I spent" become a secondary pair (tinted green and red surfaces with text, not saturated fills);
  - entries as one `Group` per day;
  - bills, goals and the month in groups;
  - money in neutral type and never a coin;
  - empty states through `EmptyState`.
- **Steps:**
  1. Extend `check-finance` so it asserts no `.game-cash` inside `.bank`, and the made/spent buttons are ≥ 48 px high → FAIL.
  2. Implement → PASS.
  3. Run the design check; commit "Bank: grouped, calmer, real money looks real".

### Task 11: Jobs
- **Files:** `src/screens/JobsScreen.tsx`, `src/screens/PlanView.tsx`, `src/screens/CalendarView.tsx`, mission card CSS.
- **Test:** `check-composer`, `check-planner`, `check-calendar`, `e2e-features`, `check-design SCREENS=jobs`.
- **Changes:**
  - one segmented control for the view;
  - filter chips (Mine / Sent / History with counts) on one line;
  - the mission card: one colour signal (the glyph tile), title, one meta line (time · place · objectives), rewards as XP + `GameCash`, stars right.
- **Steps:**
  1. Add to `e2e-features`: the jobs screen has exactly one `.seg` above the list, and every mission card has a `.game-cash` → FAIL.
  2. Implement → PASS; commit "Jobs: one control, cleaner mission cards".

### Task 12: Stats
- **Files:** `src/screens/ProgressScreen.tsx`, `FutureView` header, CSS.
- **Test:** `check-together`, `check-future`, `check-design SCREENS=progress`.
- **Changes:**
  - the rank hero;
  - head-to-head;
  - dailies as a compact `Group`;
  - career as 3 key numbers + "More" (the other three in a sheet);
  - achievements: unlocked first, locked behind "+N locked" (expands in place);
  - all game cash as `GameCash`.
- **Steps:**
  1. Add to `check-together`: the Stats scroll height ≤ 2.2 viewports in the demo, and the locked achievements are collapsed by default and expand on tap → FAIL.
  2. Implement → PASS; commit "Stats: shorter, unlocked first".

### Task 13: The sweep
- **Files:** MissionSheet, Composer, Calendar EventSheet, Memories, DecisionCenter, FutureView, Safehouse and Arcade hub chrome (not the art), ActivitySheet, Today, Onboarding, Confirm, Sheet, toasts, loading/empty/error states.
- **Changes:**
  - buttons, icon buttons, radii, type and spacing on the tokens;
  - the sheet close button at 44;
  - empty states through `EmptyState`;
  - game cash through `GameCash`.
- **Test:** `check-design SCREENS=all` runs with sheets opened. Add a `SHEETS=1` mode that opens the mission sheet, composer, event sheet, memory item, decision detail, future goal, the activity feed and notify settings.
- **Steps:**
  1. `SHEETS=1` → FAIL.
  2. Fix → PASS.
  3. Commit "Sweep: every sheet on the system".

### Task 14: QA, docs, preview
- **Steps:**
  1. The full regression from Task 9 Step 1, with `check-design SCREENS=all SHEETS=1` in 3 languages × 2 themes × 320/375/390.
  2. Update `docs/design/system.md` (final) and HANDOFF (a design-system section, where things moved: Settings, places, rewards; how to add a screen on the system).
  3. Screenshot set and before/after.
  4. Preview deploy; **stop for the owner's OK** before prod.
  5. Prod: there is no DB migration, so take a backup only if anything server-side changed (expected: nothing). Fast-forward `main`, `final-polish` = `main`, deploy `--prod`, smoke the demo checks on prod.
