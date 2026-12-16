// To-do reminders: on the morning a to-do with a reminder is due, whoever takes care of it hears about it
// (both of you, for "either of us"). A to-do that became a mission is left to the mission's own deadline.
import type { Lang } from './pushText.js';
import { cronText } from './pushText.js';

export interface TaskRow {
  id: string; crew_id: string; assignee: string | null; title: string; due_day: string | null; at_time: string | null;
  remind: boolean; done_at: string | null; list_id: string | null; mission_id: string | null;
}

/** One line per to-do of this person due today, untimed first, then by time. */
export function taskLines(rows: TaskRow[], member: { id: string; crew_id: string | null }, today: string, lang: Lang): string[] {
  const clock = cronText(lang).clock;
  return rows
    .filter((r) => r.crew_id === member.crew_id && r.remind && !r.done_at && !r.list_id && !r.mission_id && r.due_day === today
      && (r.assignee == null || r.assignee === member.id))
    .sort((a, b) => (a.at_time ?? '').localeCompare(b.at_time ?? ''))
    .map((r) => (r.at_time ? `${r.title} · ${clock(r.at_time)}` : r.title));
}
