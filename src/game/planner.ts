/** Shared Life Planner: to-dos, chores that come back, shopping lists, and the week at a glance. */
import { addDays, daysBetween } from './finance';
import { itemsOn, type CalItem } from './calendar';
import type { Mission, Repeat, Task, World } from './types';

/** The n-th date of a repeating to-do (n = 0 is the anchor). Months clamp to the month's end and come back. */
export function taskDue(anchor: string, repeat: Repeat, n: number): string {
  if (repeat === 'daily') return addDays(anchor, n);
  if (repeat === 'weekly') return addDays(anchor, 7 * n);
  if (repeat === 'none') return anchor;
  const [y, m, d] = anchor.split('-').map(Number);
  const ty = y + Math.floor((m - 1 + n) / 12);
  const tm = ((m - 1 + n) % 12) + 1;
  const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  return `${ty}-${String(tm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

const anchorOf = (t: Task) => t.repeat_anchor ?? t.due_day!;

/** Where ticking a chore off moves it: the first repeat after the later of its date and `today` (as the server does). */
export function nextDueAfter(t: Task, today: string): string {
  const after = t.due_day && t.due_day > today ? t.due_day : today;
  const anchor = anchorOf(t);
  const gap = Math.max(0, daysBetween(anchor, after));
  let i = t.repeat === 'daily' ? gap : t.repeat === 'weekly' ? Math.floor(gap / 7) : Math.max(0, Math.floor(gap / 31) - 1);
  for (;;) {
    const d = taskDue(anchor, t.repeat, i);
    if (d > after) return d;
    i++;
  }
}

/**
 * Is this to-do on `day`? One-offs on their date while open; chores on their current date and, for weekly and
 * monthly ones, on the repeats after it. A daily chore shows only its next date, so a month is not all dots.
 */
export function taskOccursOn(t: Task, day: string): boolean {
  if (t.list_id || !t.due_day || t.done_at || day < t.due_day) return false;
  if (day === t.due_day) return true;
  if (t.repeat === 'none' || t.repeat === 'daily') return false;
  const anchor = anchorOf(t);
  const gap = daysBetween(anchor, day);
  if (t.repeat === 'weekly') return gap % 7 === 0;
  for (let i = Math.max(0, Math.floor(gap / 31) - 1); ; i++) {
    const d = taskDue(anchor, 'monthly', i);
    if (d === day) return true;
    if (d > day) return false;
  }
}

const LIVE = new Set(['offered', 'active', 'review']);
export type TaskState = 'open' | 'done' | 'mission';

/** A to-do turned into a mission follows the mission: done with it, open again if it did not happen. */
export function taskState(t: Task, missions: Mission[]): TaskState {
  if (t.done_at) return 'done';
  if (t.mission_id) {
    const m = missions.find((x) => x.id === t.mission_id);
    if (m?.status === 'completed') return 'done';
    if (m && LIVE.has(m.status)) return 'mission';
  }
  return 'open';
}

export type TodoFilter = 'all' | 'mine' | 'partner' | 'shared';
export const TODO_FILTERS: TodoFilter[] = ['all', 'mine', 'partner', 'shared'];

export function matchesFilter(t: Task, f: TodoFilter, uid: string): boolean {
  if (f === 'mine') return t.assignee === uid;
  if (f === 'partner') return t.assignee !== null && t.assignee !== uid;
  if (f === 'shared') return t.assignee === null;
  return true;
}

export interface TodoGroups { late: Task[]; today: Task[]; soon: Task[]; someday: Task[]; done: Task[] }

/** The to-do list: late, today, soon, some day, and what was done in the last week (newest first). */
export function todoGroups(world: World, today: string, f: TodoFilter, uid: string): TodoGroups {
  const g: TodoGroups = { late: [], today: [], soon: [], someday: [], done: [] };
  const weekAgo = addDays(today, -7);
  for (const t of world.tasks) {
    if (t.list_id || !matchesFilter(t, f, uid)) continue;
    if (taskState(t, world.missions) === 'done') {
      const at = t.done_at ?? world.missions.find((m) => m.id === t.mission_id)?.completed_at ?? null;
      if (at && at.slice(0, 10) >= weekAgo) g.done.push(t);
      continue;
    }
    if (!t.due_day) g.someday.push(t);
    else if (t.due_day < today) g.late.push(t);
    else if (t.due_day === today) g.today.push(t);
    else g.soon.push(t);
  }
  const byDue = (a: Task, b: Task) => (a.due_day! < b.due_day! ? -1 : a.due_day! > b.due_day! ? 1 : (a.at_time ?? '') < (b.at_time ?? '') ? -1 : 1);
  g.late.sort(byDue);
  g.soon.sort(byDue);
  g.today.sort((a, b) => (a.at_time ?? '') < (b.at_time ?? '') ? -1 : (a.at_time ?? '') > (b.at_time ?? '') ? 1 : 0);
  g.someday.sort((a, b) => (a.created_at < b.created_at ? -1 : 1));
  g.done.sort((a, b) => ((a.done_at ?? '') > (b.done_at ?? '') ? -1 : 1));
  return g;
}

/** Monday of the week `day` is in. */
export function weekStart(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return addDays(day, -((wd + 6) % 7));
}

/** Seven days from `start`, each with what the calendar has on it (to-dos and bills included). */
export function weekDays(world: World, start: string): { day: string; items: CalItem[] }[] {
  return [0, 1, 2, 3, 4, 5, 6].map((i) => { const day = addDays(start, i); return { day, items: itemsOn(world, day) }; });
}

/** The items of a list: open first (oldest first, as they were added), ticked ones after. */
export function listItems(world: World, listId: string): { open: Task[]; done: Task[] } {
  const items = world.tasks.filter((t) => t.list_id === listId);
  return {
    open: items.filter((t) => !t.done_at).sort((a, b) => (a.created_at < b.created_at ? -1 : 1)),
    done: items.filter((t) => t.done_at).sort((a, b) => ((a.done_at ?? '') > (b.done_at ?? '') ? -1 : 1)),
  };
}
