# Dashboard — design (branch `life`)

## Intent
Owner's brief: "contextual cards in a clear hierarchy; keep the existing navigation and game identity."
One glance answers: what needs me, what is happening today, what is next, how are we doing.

## Where
The top of the Phone tab, under the profile card, replacing the single "Next up" line. The five tabs stay as they
are; the map stays the first screen (the game's identity). Phone is the in-game phone, so its home screen becomes
the couple's home screen.

## Hierarchy (top to bottom, each part hidden when empty)
1. **Needs you** — one card, a row per kind with a count, the most pressing first:
   missions offered to you · proof waiting for your approval · decisions waiting on your answer · your to-dos
   late or due today (yours or "either of us") · bills late or due today (shared or yours) · arcade games where it is
   your move. Late items are marked. Each row opens the place where it is done.
2. **Today** — events, mission deadlines and the anniversary today (time first), and your daily challenges
   (done of total). With nothing on: "A free day" and a button to plan something.
3. **Next** — the next event or anniversary in 30 days (the old Next up line).
4. **Us** — the open Future Together goal with the nearest date (progress bar), and "On this day" from Memories.

## Approaches
1. **A section at the top of Phone (chosen).** No new tab, nothing moves; all data is already loaded.
2. A sixth tab "Home" — changes the navigation the owner asked to keep.
3. Cards over the map — crowds the game view and hides the map, the app's identity.

## Rules
- No new tables; computed from the loaded world (`src/game/dashboard.ts`, tested).
- Counts only, no scores; money appears only as "a bill is due" (no balances, no comparisons between partners).
- Private answers, the partner's personal bills and personal to-dos assigned to the partner are not counted.

## Left to the builder
Copy, icons, exact order inside "Today".
