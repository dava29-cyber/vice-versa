# VICE VERSA — UI/UX refactor (design)

Branch `ux-refactor`. Audit: `docs/design/ux-audit.md`. The owner's brief is the pasted "VICE VERSA — UI/UX Refactoring" (16.12.2026).

## Intent
The app works. It should now feel like **one coherent, premium product**, with the polish of a native iOS app and its own personality: a GTA-inspired night city, sunset pink→gold, voxel and pixel art, cinematic game moments.

The goal is not a bigger app. It is a calmer, better-ordered one where the important thing on each screen is obvious and reachable by thumb.

## Goals
- A permanent design system (`docs/design/system.md` + CSS tokens) that every screen follows. It covers:
  - type, spacing, colour and gradients;
  - navigation, components, sheets, motion and touch;
  - states (loading, empty, error);
  - the voxel art and both themes.
- **Phone:** a compact in-game smartphone hub.
- **Settings:** a dedicated screen.
- **Map:** clearer hierarchy, controls in reach of the thumb.
- **Chat:**
  - refined;
  - wallpaper;
  - live cards and "Share to chat", which finishes chat plan Tasks 6–7.
- **Profile photos** used everywhere a person appears.
- **Bank, Jobs, Stats:** better hierarchy, grouping and readability.
- **Every screen** in EN/UK/RU, Night/Day, 320–430 px, iPhone safe areas.

## Non-goals
- No major new features, no new paid services, and no removal of existing functions.
- No database schema change, except what avatars or cards may need. Expected: none.

## Anti-goals (failure even if it "works")
- A generic SaaS or productivity look: grey cards, the default font stack, everything rounded the same, gradients as decoration.
- Losing the game voice: Anton titles, HUD labels, neon, cinematic overlays.
- Hiding a function so that a person cannot find what they used yesterday.

## Decisions taken with the owner
- **Game cash vs real money: option A.**
  - Game cash keeps `$` (GTA spirit) but always appears gold, with a coin mark, everywhere: HUD, rewards, shop, mission cards and Stats.
  - Real money (Bank, goals, budgets, Future) never has a coin. It uses neutral text, and red/green only for over/under.
- **The order of the work:**
  1. Phone, Settings, Map and Chat become the preview.
  2. Owner's OK.
  3. The rest of the screens.
  4. Full QA.
  5. A preview deployment.
  6. Prod only after the owner's OK.

## Approaches considered
1. **Token-first refactor of the existing CSS and components** (chosen).
   - Define tokens and a small set of primitives: `.group` / `.row` lists, buttons, `IconButton`, `SectionLabel`, `ScreenHeader`, `Coin`/`GameCash`, `EmptyState`.
   - Migrate screens onto them one by one.
   - Keeps all logic and tests and changes the look in place. Cost: careful CSS cleanup in a 1245-line `app.css`.
2. **New component library (headless UI or Tailwind) and a rebuild of the screens.** Rejected:
   - it adds dependencies and rewrites working screens;
   - it risks regressions in features the e2e checks cover;
   - it tends to the template look we want to avoid.
3. **Static HTML mockups first, then the build.** Rejected for the main path. The owner wants to see things in the app itself, and mockups drift from the real fonts and data. Previews are the real screens on a Vercel preview deployment, with Playwright screenshots.

## Design system (summary; full text in `docs/design/system.md`)

**Type.** One scale, minimum 12 px:

| Token | Size | Use |
|-------|------|-----|
| `--t-hero` | 56 px | hero numbers: level, big money |
| `--t-screen` | 40 px | tab titles |
| `--t-display` | 28 px | sheet and card hero titles |
| `--t-title` | 20 px | Anton |
| `--t-body` | 16 px | Barlow |
| `--t-meta` | 14 px | Barlow and Barlow Condensed |
| `--t-label` | 12 px | Barlow Condensed 600 caps, tracking 0.08em |

- Anton is for titles only.
- Condensed caps are for labels, tabs and chips only.
- Body text is sentence case.

**Spacing.** 4-pt steps: 4 / 8 / 12 / 16 / 20 / 24 / 32. The screen gutter is 16; a group's inner padding is 16.

**Radii.** Three values plus circles:
- `--r-s` 12 (icon tiles, inputs, small chips);
- `--r-m` 20 (groups, cards, sheets);
- pill 999.

**Colour.** The existing Night and Day tokens stay as they are, with these semantic additions:
- `--accent` (pink);
- `--game-cash` (gold);
- `--money-in` and `--money-out` (real money);
- `--surface-1` and `--surface-2`;
- `--hairline`.

**Gradient budget.** `--sunset` is allowed on:
- the one primary action per view (the "+" FAB, the primary button);
- the player's XP and progress fills;
- a small brand accent (the rank title).

It is not used on chat bubbles, borders, chips or icons.

**Surfaces.**
- Lists are **iOS-style inset groups**: one rounded panel, rows of at least 52 px, hairline separators inset past the icon.
- Cards are only for things that are objects: missions, hub tiles, the player card, a chat card.

**Buttons.**
- Primary: sunset, height 48.
- Secondary: a tinted surface with a hairline.
- Plain: text in the accent colour.
- Destructive: red text or a red tint.
- Small buttons are 40.
- Icon buttons are 44 × 44 (the visual icon may be smaller; the hit area is not).

**Navigation.**
- Every tab uses one `ScreenHeader`: Anton title on the left, actions on the right (chat, bell, then one contextual action).
- Pushed full screens (Chat, Settings) use a back chevron and a centred title.
- Sheets for tasks: grabber, title, close at 44 px.

**Motion.**
- Press: scale 0.97, 120 ms.
- Sheet in: 280 ms, cubic-bezier(.2, .8, .2, 1).
- Push screen: 260 ms slide from the right.
- With `prefers-reduced-motion`, everything becomes a fade.
- One cinematic moment per event (the existing overlays), nothing decorative on idle.

**Touch.**
- Targets of 44 pt or more, 8 px or more apart.
- `:active` feedback on every tappable thing.
- `navigator.vibrate(10)` only for confirmations; iOS ignores it, which is fine.

**States.** One `EmptyState` (a voxel or icon, one line of what to do, one action), one loading skeleton style, and error copy that says what happened and how to fix it.

**Voxel art.**
- Hub icons are rendered by the existing engine (`src/art/voxel.ts`).
- They share one set of rules: an isometric 2:1 view, the same 10×10 base tile, night lighting with one coloured neon light, a transparent background, rendered at 2× and cached.
- Six subjects:
  - Safehouse: an apartment block with lit windows;
  - Arcade: a cabinet with a glowing screen;
  - Memories: a stack of photos or a camera;
  - Decide: balance scales;
  - Planner: a clipboard with a calendar;
  - Future: a small plane on a runway light.
- Day theme: the same icons on a light tile.

**Themes.** Every token has its Day value. Day is checked by screenshot on every screen. Cutscenes keep Night (`.night`).

## Screens

### Phone (hub)
- **Header:** "Empire City · Day 612" as the status line, then chat, bell and a **gear** (Settings).
- **Player card**, compact (~96 px):
  - avatar with level ring, name, rank title;
  - XP bar;
  - game cash with the coin;
  - the edit pencil, which opens the profile.
- **Today:** one group with the next item, daily challenges, and "Needs you" rows. Each row shows only when it applies; the count of hidden rows sits behind "More".
- **Hub grid 2 × 3** of voxel tiles: Safehouse, Arcade, Memories, Decide, Planner, Future. Each has a one-line live status (e.g. "1 waiting on you") and a badge where it applies.
- **Compact rows** for My Places (a count and the first three, then "All places") and Rewards (cash, shop, vouchers, gifts) that open their own sheets.
- **The shared goal line** stays (Japan 75 %).
- **Settings leave Phone completely.** Target: Phone fits in about 1.5 screens.

### Settings (pushed full screen from the gear)
Grouped rows:

| Group | Contents |
|-------|----------|
| Profile and account | photo, name, title, blip colour; sign out (or the demo switch/reset) |
| Couple | crew name, together since, how you live |
| Notifications | the push switch on this device, then the existing notification settings |
| Privacy and security | the existing privacy view |
| Appearance | Night/Day/Auto; chat wallpaper on/off; sound effects |
| Language | EN / UK / RU |
| Data | export my data; delete account |

The version line goes at the bottom. Existing sheets are reused as pushed pages or sheets; no function is lost.

### Map
- **Road hierarchy:** motorway > major > secondary > minor.
  - Minor roads and paths: about 35 % of today's weight at night, a soft lavender by day.
  - Labels quieter.
  - Water, parks and the neon tone stay.
- **Markers:**
  - players show their **photo** (or the letter if there is none) with a colour ring;
  - missions keep their category glyphs;
  - places are smaller and quieter than missions.
- **Controls:**
  - chat and bell stay top-right in the HUD row;
  - locate, home and memory lane move to **one vertical cluster bottom-right**, above the card strip, in thumb reach;
  - the demo pill and attribution are compacted to the bottom-left edge.
- **Cards:** the mission and place cards get one layout: category glyph, title, one meta line, the primary action. The strip shows a peek of the next card.

### Chat
- **Outgoing bubble:**
  - a solid deep rose (`--bubble-out`) with a faint top-light, at night;
  - a pale rose with dark text, by day.
- **Incoming bubble:** `--surface-2`.
- **Photos:** no border, radius 18, time over a soft scrim.
- **Grouping:** 2 px inside a run, 12 px between runs; the tail only on the last; day separators as quiet pills.
- **Composer:** 44 px field, 16 px text (no iOS zoom), safe-area aware, stays above the keyboard with `visualViewport` resize handling.
- **Wallpaper:** an optional subtle pattern (pixel skyline and stars, at about 4 % ink). It is on by default and switched off in Settings → Appearance; the choice is per device.
- **Live cards and Share to chat:** exactly as in the chat plan, Task 6 (`docs/superpowers/plans/2026-12-17-chat.md`), styled in the new system. Also Task 7: my messages in the data export.

### Profile photos
- Upload already exists (profile sheet, private bucket, signed URLs).
- Settings → Profile gets a clear "Change photo / Remove photo".
- The same `Avatar` (photo or letter, with the colour ring) is used on:
  - map markers;
  - the chat header, and the chat cards where a person shows;
  - feed rows;
  - the player and head-to-head cards;
  - the Safehouse, wherever a person is shown.

### Bank, Jobs, Stats (after the preview is approved)
- **Bank:**
  - neutral money typography;
  - "I made / I spent" as one secondary pair instead of two clashing saturated pills;
  - entries as one group per day.
- **Jobs:**
  - one segmented control (Missions / Plan / Calendar) with the filter as compact chips;
  - mission cards with one category signal (glyph colour), title, one meta line, and rewards in the game-cash style.
- **Stats:**
  - the hero rank card;
  - head-to-head;
  - daily challenges as a compact group;
  - career as 3 key numbers;
  - achievements: unlocked first, locked collapsed into "+N locked".

All existing functions stay.

## Constraints
- Free plans only.
- Real data untouched.
- Every existing check must keep passing (selectors may be updated with a ruling):
  - vitest and API tests;
  - SQL tests;
  - the browser checks (e2e-features, check-*).
- Copy rules from HANDOFF (tone, «ты», no gendered past tense). Every new string in EN, UK and RU.
- Layout: 320 px without horizontal overflow; both themes; reduced motion respected.

## Left to the builder
- The exact copy of new labels.
- Fine pixel values within the tokens.
- The voxel compositions within the stated subjects and rules.
- Which old CSS rules to delete once screens no longer use them.

## Cannot be verified here (say so in the report)
The real iOS keyboard, standalone PWA launch and haptics on a real iPhone. They are covered by layout rules and checked by the owner on their phone.
