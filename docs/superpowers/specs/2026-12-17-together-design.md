# Together — achievements for shared goals (design)

From the “Life Together Update”: *achievements and Safehouse items for shared goals; do not reward or
punish income, financial difficulty or conflicts; encourage cooperation.*

## What the couple gets
- **Three couple achievements**, one set for the two of you (not per person), shown in Stats → Progress
  above the personal ones, under “Together”:
  - **Dream come true** — reach a Future Together goal (1).
  - **Of one mind** — make 3 decisions together in the Decision Center (3). A decision can only be made
    after both private answers are in, so every one counts as a joint one.
  - **Scrapbook** — keep 10 memories of your own in Memories (10).
- **Three Safehouse items** that open with them, bought with mission cash like every other item:
  - `vision_board` (wall, $1,500) — Dream come true.
  - `table_chess` (coffee table, $800) — Of one mind.
  - `album_shelf` (shelf, $1,100) — Scrapbook.
- No XP, no cash and no penalties. Nothing counts money, income, savings or disagreements.

## Rules
- The server decides whether an item is open (`room_item_open` gets a `us:<id>` kind backed by
  `crew_achievement_reached(crew, id)`), the client mirrors it (`togetherFor(world)`).
- Couple achievements cannot carry gifts (gifts are promised to one person; `set_gift` keeps its list).
- Existing items and their conditions do not change.

## Approaches
1. **Couple achievements + new items (chosen).** Small migration (two functions, catalog rows), client mirror,
   three voxel models. Fits the Safehouse economy and needs no new tables.
2. Personal achievements for shared goals — rejected: shared goals belong to both, and a per-person count
   would reward whoever pressed the button.
3. Bonus XP/cash for shared goals — rejected: changes the mission economy and turns shared life into points.

## Rollout
Migration `supabase/migrations/2026-12-17-together.sql` after memories (it reads `future_goals`,
`decisions`, `memories`), then the code.
