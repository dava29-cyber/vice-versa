/** The couple's calendar: their events, live mission deadlines and the anniversary, day by day. */
import type { NewMission } from '../backend/types';
import type { CalEvent, Mission, Place, World } from './types';

export type CalItem =
  | { kind: 'event'; event: CalEvent; time: string | null }
  | { kind: 'mission'; mission: Mission; time: string }
  | { kind: 'anniversary'; years: number };

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const parse = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(y, m - 1, d); };
const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;

/** Device-local YYYY-MM-DD of a timestamp. */
export function localDay(iso: string): string {
  return ymd(new Date(iso));
}

/** Monday-first weeks covering `month` (YYYY-MM), days of the neighbouring months included. */
export function monthWeeks(month: string): string[][] {
  const [y, m] = month.split('-').map(Number);
  const first = new Date(y, m - 1, 1);
  const start = new Date(y, m - 1, 1 - ((first.getDay() + 6) % 7));
  const last = new Date(y, m, 0);
  const weeks: string[][] = [];
  const d = new Date(start);
  while (d <= last) {
    const wk: string[] = [];
    for (let i = 0; i < 7; i++) { wk.push(ymd(d)); d.setDate(d.getDate() + 1); }
    weeks.push(wk);
  }
  return weeks;
}

/** Does a yearly date (YYYY-MM-DD it started) fall on `day`? Feb 29 shows on Feb 28 in other years. */
function yearlyOn(start: string, day: string): boolean {
  if (day < start) return false;
  const [, sm, sd] = start.split('-').map(Number);
  const [y, m, d] = day.split('-').map(Number);
  if (sm === 2 && sd === 29 && !isLeap(y)) return m === 2 && d === 28;
  return sm === m && sd === d;
}

const LIVE = new Set(['offered', 'active', 'review']);

export function itemsOn(world: World, day: string): CalItem[] {
  const out: CalItem[] = [];
  const started = world.crew.started_on;
  if (started && started < day && yearlyOn(started, day)) out.push({ kind: 'anniversary', years: Number(day.slice(0, 4)) - Number(started.slice(0, 4)) });
  const timed: CalItem[] = [];
  for (const e of world.events ?? []) {
    if (e.yearly ? !yearlyOn(e.day, day) : e.day !== day) continue;
    if (e.at_time) timed.push({ kind: 'event', event: e, time: e.at_time });
    else out.push({ kind: 'event', event: e, time: null });
  }
  for (const m of world.missions) {
    if (!m.deadline || !LIVE.has(m.status) || localDay(m.deadline) !== day) continue;
    const t = new Date(m.deadline);
    timed.push({ kind: 'mission', mission: m, time: `${pad(t.getHours())}:${pad(t.getMinutes())}` });
  }
  timed.sort((a, b) => ((a as { time: string }).time < (b as { time: string }).time ? -1 : 1));
  return [...out, ...timed];
}

export function itemsByDay(world: World, month: string): Record<string, CalItem[]> {
  const map: Record<string, CalItem[]> = {};
  for (const day of monthWeeks(month).flat()) map[day] = itemsOn(world, day);
  return map;
}

/** The next event or anniversary from `today` (inclusive) within `withinDays`. */
export function nextUp(world: World, today: string, withinDays = 30): { day: string; item: CalItem } | null {
  const d = parse(today);
  for (let i = 0; i <= withinDays; i++) {
    const day = ymd(d);
    const item = itemsOn(world, day).find((x) => x.kind !== 'mission');
    if (item) return { day, item };
    d.setDate(d.getDate() + 1);
  }
  return null;
}

/** "Fri, Dec 18, 8:00 PM" or "Fri, Dec 18". */
export function whenLabel(day: string, time: string | null): string {
  const d = parse(day);
  const date = d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  if (!time) return date;
  const [h, m] = time.split(':').map(Number);
  return `${date}, ${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}

/** What the mission composer starts with when an event becomes a mission. */
export function missionPreset(e: CalEvent, places: Place[]): Partial<NewMission> {
  const d = parse(e.day);
  const [h, m] = (e.at_time ?? '23:59').split(':').map(Number);
  d.setHours(h, m, 0, 0);
  const place = e.place_id ? places.find((p) => p.id === e.place_id) : undefined;
  return {
    title: e.title,
    deadline: d.toISOString(),
    ...(e.note ? { briefing: e.note } : {}),
    ...(place ? { lat: place.lat, lng: place.lng, place_name: place.name } : {}),
  };
}
