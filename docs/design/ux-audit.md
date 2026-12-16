# VICE VERSA — UX audit (16.12.2026, before ux-refactor)

How we looked: the demo, iPhone 13 size (390×664 usable), Night and Day themes, EN.
- Every tab was screenshotted at its full scroll height (`docs/design/audit/`).
- A script measured type sizes, corner radii and tap targets on each screen.
- The UI/UX Pro Max guidelines (touch, type, navigation, motion) served as a checklist.
- The judgement is a product designer's: what a person sees, where their thumb goes, what the screen asks of them.

What works and must stay:
- the night city palette (violet ink, sunset pink→gold);
- Anton and Barlow Condensed as the game voice;
- the floating tab bar with the sunset "+";
- the voxel Safehouse and the arcade thumbnails;
- the cinematic overlays;
- Day as a true second theme, not an inverted afterthought.

Nothing below is a bug in function. It is about hierarchy, consistency and comfort.

## 1. System-wide

| # | Finding | Evidence | Effect on a person |
|---|---------|----------|--------------------|
| S1 | **Too many type sizes.** | 13 distinct sizes on Phone, 13 on Bank, 11 on Stats (10, 10.56, 11, 12, 12.48, 13, 13.44, 14, 15, 16, 17, 21, 24…). 15 text nodes under 12 px on Phone, 14 on Jobs. | No clear reading order; small HUD labels (10–11 px, tracked caps) are hard to read outdoors. |
| S2 | **Ten corner radii.** | 999, 50 %, 30, 22, 16, 14, 11, 10, 9 px on one screen. | Cards, chips and buttons don't feel like one family. |
| S3 | **Everything is a card.** | Places: each row is its own card. Settings: each row is its own card. Hub entries: each is a 100 px card. Reward items: each is a card. | Long, heavy scroll. Nothing groups, so nothing stands out. |
| S4 | **Gradient overuse.** | The sunset gradient appears on the FAB, primary buttons, progress bars, outgoing chat bubbles, photo bubble borders, ranks and rings. | The accent stops meaning "this is the main action". |
| S5 | **Uppercase condensed caps are the default voice.** | Section labels, buttons, meta lines, tab names, chips. | Loud everywhere; the game feel would land harder if caps were kept for titles and labels. |
| S6 | **Small tap targets.** | 34×34 icon buttons (edit and delete places, sheet closers), 36 px small buttons, 26 px place pins. | Below the 44 pt iOS minimum; misses on the move. |
| S7 | **Headers differ per tab.** | Jobs / Bank / Stats: a giant Anton title and actions. Bank adds an eyebrow ("Real-life money") and the crew name. Phone has no title, only crew and day. The map has a player HUD instead. | Each tab feels like a different app. |
| S8 | **Inconsistent states.** | Empty, loading and error states are written differently per screen: some cards, some dim text, some toasts. | |

## 2. Phone (hub)

- **3344 px tall**, about 5 screens of scroll: profile, "Needs you", today, goal, four large entries (Safehouse, Arcade, Memories, Decide), places, reward shop, vouchers, then all settings.
- **Settings are buried at the bottom.** Push, notifications, privacy, sound, language, appearance, crew name, how you live, demo/reset are mixed with game content.
- **Uneven entries.** The four big entries are 100 px each. Decide has no illustration (just an icon), while the others have art. Planner and Future are not here at all: they hide in Jobs → Plan and Stats → Future.
- **Places.** Each place is a card with 34 px edit and delete buttons. The partner's places have no actions, so the rows are misaligned.
- **Rewards and vouchers** take another full screen. That is fine content, but there is no entry point that summarises it.

## 3. Map

- **Weak road hierarchy.** At night every street, minor ones included, is drawn in the same mid-pink. In Day the minor roads are bright pink on white. Mission markers and the players compete with the grid.
- **Five floating controls stacked on the right** (chat, bell, home, locate, memory lane), plus Aislinn's marker clipping the right edge. The column starts at the top, out of thumb reach.
- **The bottom is crowded.** Attribution, the "Demo · playing as David" pill, the card strip and the tab bar all sit over the map. The mission cards are cut off at the edge, with no sign that they scroll.
- **Player markers show letters only.** Avatars don't appear on the map even though profile photos exist.

## 4. Chat

- **Outgoing bubbles use the full sunset gradient.** At chat length it is loud and lowers text contrast on the gold end.
- **Thick framed photos.** Photos sit in a framed bubble with the gradient around them.
- **Tight spacing.** Little difference between messages in a run and runs from different people. Day separators blend in.
- **No wallpaper.** The background is flat.
- **No live cards yet.** Cards and "Share to chat" are planned (chat plan, Task 6) but not built.
- **Composer on iPhone.** The field is 42 px. iOS zooms in on focus if the font is under 16 px; the field is 16 px, which is OK. Safe-area padding is present. Not tested on a real iPhone keyboard; Playwright cannot raise the iOS keyboard.

## 5. Bank, Jobs, Stats

- **Bank.** Clear real-money framing ("Real-life money"). The day card is strong. The I made / I spent buttons are two saturated pills of different hues (teal, coral) that clash with the palette. Entries are separate cards again.
- **Jobs.** Two stacked segmented controls (Missions/Plan/Calendar, then My jobs/Sent/History) cost 120 px before content. Mission cards repeat the category twice (a colour bar and a chip) and put stars, timer, objectives, XP and cash on three lines.
- **Stats.**
  - The page is 2658 px long.
  - The achievement grid has 19 tiles of equal weight, locked and unlocked alike.
  - The career stats are six boxes in equal emphasis.
  - Daily challenges sit in the middle of the page.
  - Game cash ($1,300) and real money are visually alike: the same green, the same "$". That is a risk of confusing game cash with the bank.

## 6. Mobile and PWA

- Safe areas are respected (`--safe-top` / `--safe-bottom`).
- The tab bar floats over content and lists end with padding, so nothing is hidden at the end of a scroll.
- Sheets open from the bottom with a scrim. Their close buttons are small (34 px). Scroll position is not remembered between tabs.
- **Not verifiable here:** the real iOS keyboard, standalone launch and haptics. These are checked by layout rules and need a test on the real iPhone.
