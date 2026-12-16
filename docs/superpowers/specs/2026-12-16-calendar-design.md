# Calendar — design (approved 2026-12-16)

## Why
David and Aislinn want one place to mark their dates (plans, trips, birthdays, anniversaries) and see at a glance what is when. Dates already exist in the app but are scattered (mission deadlines, the "days together" counter in the safehouse); there is nowhere to put their own events.

## Goals
- A shared month calendar both partners see and edit.
- Their own events: title, day, optional time (else all day), yearly repeat, optional place from their places, optional note.
- Shown together with mission deadlines and the anniversary, so one look answers "what's coming".
- Ties into the game: any event can become a mission with that deadline.

## Non-goals
- Sync with Apple/Google Calendar (possible later as a subscription link).
- Invites to other people, shared calendars beyond the couple, hour-by-hour day view.
- Recurrence other than yearly.

## Anti-goals
- A sixth tab or anything that makes the main screens heavier.
- Reminders that nag: at most one push per day about events.

## Approaches considered
1. **Events table + calendar inside the Jobs tab (chosen).** A small `events` table with the same crew rules as places; the Jobs tab gets a List / Calendar switch. Cheap, fits existing patterns.
2. Events as missions with a "plan" flag — rejected: missions carry rewards, statuses and proof; a dinner reservation is not a job.
3. Only an export to the phone's calendar — rejected: does not give them a shared, visual view inside VICE VERSA, and needs a calendar server.

## What they see
- Jobs tab: segmented switch **List / Calendar** at the top. The choice is remembered on the phone.
- Month grid (week starts Monday, as in the approved sketch), ‹ › to change month, today highlighted.
- Marks on days: pink dot = their event, category-colour dot = a live mission deadline, gold star = anniversary (from the crew's start date, every year).
- Tap a day: list of that day below the grid with an **Add** button (pre-filled with that day).
- Tap an event: sheet to edit or delete it, with **Make it a mission** (opens the mission composer with the title, the deadline on that day and time, end of day if no time, and the place).
- Tap a mission deadline: opens the mission.
- Phone screen: one line **Next up: Dinner at Carbone · Fri 18, 8:00 PM** that opens the calendar; hidden when nothing is in the next 30 days.

## Rules
- Both partners add, edit and delete any event of the couple. The server keeps outsiders out (same crew rule as everything else) and checks the place belongs to the couple.
- Title 1–80 characters, note up to 300, time `HH:MM` or none.
- Push to the partner when an event is added ("📅 Aislinn added Dinner at Carbone · Fri, Dec 18, 8:00 PM").
- Reminder: the evening before (the existing 20:30 New York daily job), one push per person listing tomorrow's events and the anniversary. Chosen over a morning reminder because a third scheduled job may not fit the current Vercel plan, which is not changed without the owner's permission.
- Days are calendar days as typed, times are wall-clock; "tomorrow" for reminders is New York time like the rest of the app.
- Realtime: changes appear on the other phone without a reload. The demo mode works the same.

## Constraints
- No paid services. Additive migration only, backup before touching the live database, real data untouched.
- Preview before production; production migration and deploy after the owner says so.

## Left to the builder
Exact visuals within the app's style, empty states, copy details.
