# Vice Versa — design system

The rules every screen follows.
- **Tokens:** `src/styles/tokens.css`. City colours are in `src/styles/base.css`.
- **Building blocks:** `src/components/ui.tsx`.
- **Machine check:** `scripts/check-design.cjs` (type, radii, tap targets, overflow, Day contrast).
- **Audit that led here:** `docs/design/ux-audit.md`.

**The idea in one line:** a night city seen through a game phone. Loud where the game is (titles, rewards, the "+"), calm where you live (lists, money, messages).

## 1. Type
Three families, each with one job:

| Family | Job | Case |
|--------|-----|------|
| **Anton** (`.display`) | titles | uppercase |
| **Barlow Condensed** (`.hud`) | labels, tabs, chips, small stats, numbers in the HUD | uppercase, tracking 0.08em |
| **Barlow** | everything you read | sentence case |

| Token | px | Use |
|-------|----|-----|
| `--t-label` | 12 | condensed caps: labels, tab names, badges, chips |
| `--t-meta` | 14 | the second line of a row, small buttons, times |
| `--t-body` | 16 | reading text, row titles, inputs (16 means iOS never zooms) |
| `--t-title` | 20 | Anton card titles, row-group headings in content |
| `--t-display` | 28 | Anton sheet titles, hero cards |
| `--t-screen` | 40 | Anton tab titles |
| `--t-hero` | 56 | the one big number on a screen (level, today's balance) |

- **Nothing under 12 px.**
- **Exempt from the scale:** avatar letters (they scale with the avatar), the map's own drawing, voxel and canvas art, and the arcade boards.
- **Don't:** caps for body text, two Anton sizes side by side, a 13 or 15 "almost".

## 2. Space
- Steps: `--s-1..8` = 4, 8, 12, 16, 20, 24, 32.
- The screen gutter is 16.
- Inside a group: 16 across, 8 down (rows are at least 52 tall).
- Between groups: 24.
- Inside a list run: 0, joined by hairlines.

## 3. Corners
- `--r-s` 12: icon tiles, inputs, inner tiles.
- `--r-m` 20: groups, cards, sheets.
- `--r-pill`: buttons, chips, segmented controls, badges.
- Circles: avatars and icon buttons.
- 8 (`--r-xs`): only for the icon tile inside a row and tiny tags.
- Nothing else.

## 4. Colour
- City palette as before (`base.css`): violet ink, sunset pink → gold, teal, green, red; Night and Day.
- Semantic roles (`tokens.css`):

| Token | Meaning |
|-------|---------|
| `--accent` | the pink that means "you can act here"; badges |
| `--surface-1` | a group or card on the page |
| `--surface-2` | something inside it: an incoming bubble, an inset tile |
| `--hairline` | separators inside groups |
| `--game-cash` + coin | **game cash, always gold with a coin.** `.cash`, `.game-cash`, `<GameCash>` |
| `--money-in` / `--money-out` | real money only, and only for direction. **Real money is plain ink, never a coin.** |
| `--bubble-out` / `--bubble-in` | chat bubbles |
| `--made` / `--made-ink` / `--made-strong` | real money earned or put aside (Bank): tint, text, button fill |
| `--spent` / `--spent-ink` / `--spent-strong` | real money spent or owed (Bank): tint, text, button fill |

- **Gradient budget:** `--sunset` only on
  - the one primary action of a view (the "+", the primary button);
  - XP and progress fills;
  - the rank title.

  Not on bubbles, borders, chips, icons or backgrounds of lists.
- **Day contrast:** text is at least 4.5:1 against what's behind it (3:1 at 24 px or more). The check measures it.

## 5. Surfaces: group or card?
- **Group** (`<Group>` + `<Row>`): anything that is a list or a setting. One rounded surface; rows with an icon tile, title, detail, then a value, a switch or a chevron. Examples: places, settings, the feed, bank entries.
- **Card:** a thing that stands on its own and you act on. Examples: a mission, a hub tile, the player card, a chat card, the day card in Bank.
- **Don't:** a card per row, a card inside a card, shadows on rows.

## 6. Buttons and controls
| Kind | Look |
|------|------|
| Primary (`.btn.primary`) | sunset, height 48+; at most one per view |
| Secondary (`.btn`) | ink tint |
| Ghost (`.btn.ghost`) | outline |
| Destructive (`.btn.bad`) | red tint |
| Small (`.btn.sm`) | 40 high, 44 hit area |
| Icon buttons (`<IconButton>`, `.icon-btn`) | 44 circle; `.sm` is 36 drawn with a 44 hit area; `.plain` has no disc (in headers) |
| Segmented control (`.seg`) | a pill that switches **views** (Missions / Plan / Calendar); at most one per screen area |
| Filter chips (`.chips` + `.chip`, `aria-pressed`) | narrow the list inside a view (Mine / Sent / History), with a count |
| Chips | 36 drawn, 44 hit area |
| Switches (`.toggle`) | 52 × 30 |

**Touch:** every tappable thing reacts on press (scale 0.97, or a `--surface-press` row highlight), and targets sit 8 px or more apart.

## 7. Navigation
- **Tabs:** Map · Jobs · "+" · Bank · Stats · Phone, floating at the bottom. The screen ends with room for it.
- **Tab header** (`<ScreenHeader>`): an Anton title at 40 on the left; on the right, chat, bell and at most one contextual action. Phone's header is the in-game status line instead of a title.
- **Pushed screens** (Chat, Settings), with `<PushHeader>`:
  - back chevron on the left, the title centred, an action on the right;
  - they slide in from the right (`--dur-push`), and Escape or Back closes them.
- **Sheets:**
  - for a task or a detail; they rise from the bottom (`--dur-sheet`) with a grabber;
  - they close by swipe down, Escape, the scrim, or the 44 px ✕;
  - a sheet never opens a second sheet over itself: it pushes a page inside itself or closes first.

## 8. Motion
| Token | Value | Use |
|-------|-------|-----|
| `--dur-press` | 120ms | press |
| `--dur-sheet` | 280ms | sheets |
| `--dur-push` | 260ms | pushed screens |
| `--ease-out` | cubic-bezier(.2, .8, .2, 1) | all of them |

- One cinematic moment per event (mission passed, level up, month recap). Nothing moves on idle.
- `prefers-reduced-motion`: everything becomes a fade.

## 9. States
- **Loading:** a skeleton in the shape of what's coming (shimmer), never a spinner in the middle of a screen.
- **Empty** (`<EmptyState>`): a voxel or icon, one line in the app's voice that says what to do, one action.
- **Error:** says what happened and what to do, in the interface's voice (not "Oops"). Server errors go through `errors.server` in all three languages.

## 10. Voxel art
- Engine: `src/art/voxel.ts` (isometric 2:1, ambient occlusion, a light rim, coloured lights).
- Hub icons: `src/art/hubIcons.ts`, one family with fixed rules:
  - a 12 × 12 base tile in deep violet;
  - one subject;
  - one coloured neon light (pink, teal or gold);
  - T = 4 px voxels, a transparent background, cached as data URLs.
- In Day the same icon sits on a light tile; the art itself stays night-lit (it is the city).
- **Don't:** mix flat icons and voxel art in the same grid, or use emoji as icons.

## 11. Themes
- Night is the default and the city's own look. Day is the same city in lavender morning light (deeper accents so text reads). Auto follows the phone.
- Cutscenes (intro, recap, arcade, safehouse) stay Night (`.night`).
- Every screen is checked in both themes.

## 12. Copy
- Write for the person, in plain verbs.
- An action keeps its name through the flow: "Share" → "Shared to the chat".
- Errors don't apologise.
- EN, UK and RU for every string.
- Tone (HANDOFF): «ты» to one person, no gendered past tense, names undeclined, «ёлочки».

## 13. Mobile
- Safe areas: `--safe-top`, `--safe-bottom`.
- Inputs are 16 px (no iOS zoom).
- The chat composer follows `visualViewport` so the keyboard never covers it.
- Scroll lives in the screen, not the page; sheets contain their own scroll (`overscroll-behavior: contain`).
- Checked at 320, 375 and 390 px wide.

## 14. Patterns (Phase 2: Bank, Jobs, Stats)
- **Money hierarchy (Bank).** The answer first (what is left today, this month), then the two everyday actions side by side (**Made** in `--made-strong`, **Spent** in `--spent-strong`, 50 px high), then the detail as `Group` rows. Figures use tabular numbers; real money never has a coin.
- **A row you act on is the button.** A bill that is due opens its sheet from the whole row (pay, change the amount, or skip); a row you cannot act on (your partner's bill) is not a button.
- **Progressive disclosure.** What you look at weekly folds behind a toggle (`.repeat-toggle` with `aria-expanded` and a count): the repeating bills and income, the month-by-month comparison, the locked achievements (“+N locked”), the career numbers beyond the first three (a sheet). On the partner's achievements tab nothing folds: that tab is for promising gifts on locked ones.
- **Mission row.** Glyph tile in the category colour (the only colour signal; no stripe) · status and category · urgency stars / title / one meta line (time · objectives · place) · reward (+XP, `GameCash`). Meta items that do not fit wrap onto a hidden second line rather than being cut in half; the place shrinks with an ellipsis first; +XP hides under 360 px.
- **One primary action.** The tab bar's “+” creates a mission everywhere; tab headers do not repeat it. Empty lists offer the action instead.
- **Short screens.** Measured in phone screens of the installed app (844 pt): Bank day 1.01, Bills 1.51, Jobs 1.10, Stats 1.92 (it was 3.14).

## 15. Checks
- `scripts/check-design.cjs` measures the rules above on real screens: `SCREENS=phone,settings,map,chat,jobs,bank,bank-month,bank-bills,bank-goals,progress`, or `SHEETS=1` for the overlays (mission, composer, event, memories, decisions, future, activity, notifications, rewards, places, confirm, career, gift, room shop). Run it in `LANGS=en,uk,ru THEMES=dark,light WIDTHS=320,375,390` before a release.
- `scripts/check-jobs.cjs` pins the Jobs layout (one control, chips, rows without stripes, nothing cut at the edge).
