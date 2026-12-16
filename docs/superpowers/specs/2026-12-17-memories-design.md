# Memories — design (branch `life`)

## Intent
One private place where the couple's story collects itself: what they did (missions, daily photos), what they reached
(anniversaries, goals, decisions) and what they add by hand (a trip, a first date, a photo with a few words).
Owner's brief: "Timeline from completed missions, photos, places, anniversaries, trips, achievements and manual
entries. Organized by date, place and category; private. Reuse existing storage; integrate with Safehouse photo
frames and the map."

## Goals / non-goals / anti-goals
- Goals: a timeline that fills itself from what already exists; manual entries with several photos, a place and a
  date range; filters by category; a places view; "on this day"; the map's Memory lane shows them; the Safehouse
  frame shows a chosen photo.
- Non-goals: comments, likes, albums, video, sharing outside the couple, face recognition, AI captions.
- Anti-goals: no XP, cash or streaks for memories (a memory is not a chore); nothing leaves the couple.

## Approaches considered
1. **Derived timeline + one `memories` table (chosen).** Missions, dailies, anniversaries, goals and decisions are
   read from their own rows when the timeline is built; only hand-made entries are stored. Nothing is copied, so
   nothing drifts (a deleted mission disappears from the timeline too).
2. Copy every event into `memories` with triggers. One query to read, but two sources of truth, a migration that
   back-fills, and triggers on six tables.
3. Client-only (localStorage). Not shared between the two phones; rejected.

## Where it lives
- Phone → the existing «Memories» strip becomes a card (latest photos, count) that opens a tall sheet.
  Link: `/?tab=phone&memories`. The sheet is mounted at app level (like Safehouse), so the map can open it too.
- Sheet views: **Timeline** (grouped by month, newest first; filter chips All · Photos · Dates · Trips · Milestones ·
  Missions), **Places** (one row per place with count and latest photo → that place's timeline, "Show on map"),
  a memory's **detail** and the **edit** form.
- "On this day": memories from today's date in earlier years, on top of the timeline.

## Sources (derived, read-only)
| source | from | day | category |
| --- | --- | --- | --- |
| mission | completed missions | `completed_at` (local day) | romance/date → date; errand → home; others → fun |
| daily | daily challenge with a proof photo | its day | fun |
| together | `crews.started_on` | that day | milestone |
| anniversary | each full year since `started_on`, up to today | the anniversary | milestone |
| days | 100, 500, 1000, 2000… days together, up to today | that day | milestone |
| missions | the 1st, 10th, 50th, 100th, 250th, 500th completed mission | that mission's day | milestone |
| future | Future Together goal with `done_at` | that day | milestone (trip if icon is `plane`) |
| savings | shared savings goal with `done_at` | that day | milestone |
| decision | decided decision | `decided_at` | milestone |

## Hand-made memories (`public.memories`)
`title` 1..80, `note` ≤1000, `day` (required), `end_day` (optional, ≥ day), `kind` (date, trip, milestone, home, fun,
other), `photos text[]` (≤ 8, each inside the couple's storage folder), `place_name` ≤120, `lat`/`lng` (both or
neither, valid ranges), `created_by`, timestamps.
- Either partner may edit or delete (it is the couple's memory, like Future goals). `created_by` is kept.
- RLS by `my_crew()`; column grants (no writing `crew_id`/`created_by` later); guard trigger for photo paths and
  `updated_at`; realtime insert/update plus `note_delete`.
- Photos reuse the `photos` bucket and `PhotoInput`; removing a photo from a memory does not delete the file
  (the uploader may still delete it; "delete my account" removes one's own photos as before).
- Push to the partner: "{name} added a memory: {title}". No rewards.

## Map
Memory lane (the clock button) also shows hand-made memories that have a place, as small photo pins. Tapping one
opens it in the Memories sheet. "Show on map" in a memory switches to the map, turns Memory lane on and flies there.

## Safehouse frame
`crews.frame_photo` (path inside the couple's folder, check constraint). "Put in our frame" on any memory photo.
Without a choice the frame shows the latest memory photo (hand-made or mission), as before for missions.

## Privacy
Only the couple can read (RLS + storage policy). "Download my data" adds `memories` (the couple's shared entries).
Deleting an account removes memories that person created (same cascade as other shared rows; owner decision pending
in Privacy Phase 1).

## Left to the builder
Exact layout, icons, empty states, wording (EN/UK/RU), photo order (as added).
