/** Memories: the couple's timeline. Hand-made memories are stored; everything else is read from its own rows. */
import { localDay } from './calendar';
import type { Category, MemoryKind, Mission, World } from './types';

export type MemorySource =
  | 'memory' | 'mission' | 'daily' | 'future' | 'savings' | 'decision' | 'missions' | 'anniversary' | 'days' | 'together';

export interface MemoryItem {
  key: string;
  source: MemorySource;
  kind: MemoryKind;
  day: string;
  end_day: string | null;
  /** user text (a title, a challenge key for a daily); '' for milestones the app names itself */
  title: string;
  note: string;
  /** a decision's final option */
  detail: string;
  photos: string[];
  place: { name: string; lat: number | null; lng: number | null } | null;
  by: string | null;
  /** id of the row it comes from */
  ref: string | null;
  /** years, days or missions for milestones */
  n: number;
}

const RANK: Record<MemorySource, number> = {
  memory: 0, mission: 1, daily: 2, future: 3, savings: 4, decision: 5, missions: 6, anniversary: 7, days: 8, together: 9,
};
const MISSION_KIND: Record<Category, MemoryKind> = { romance: 'date', date: 'date', errand: 'home', adventure: 'fun', challenge: 'fun', heist: 'fun' };
const COUNTS = [1, 10, 50, 100, 250, 500, 1000];

const pad = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const utc = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const addDays = (day: string, n: number) => { const d = utc(day); d.setUTCDate(d.getUTCDate() + n); return ymd(d); };
/** the same date `years` later; 29 February becomes 28 February in other years */
function sameDate(day: string, years: number): string {
  const [y, m, d] = day.split('-').map(Number);
  const leap = (x: number) => (x % 4 === 0 && x % 100 !== 0) || x % 400 === 0;
  const yy = y + years;
  return `${yy}-${pad(m)}-${pad(m === 2 && d === 29 && !leap(yy) ? 28 : d)}`;
}

const blank = (p: Partial<MemoryItem> & Pick<MemoryItem, 'key' | 'source' | 'kind' | 'day'>): MemoryItem => ({
  end_day: null, title: '', note: '', detail: '', photos: [], place: null, by: null, ref: null, n: 0, ...p,
});

const missionPlace = (m: Mission) => (m.lat != null || m.place_name.trim() ? { name: m.place_name.trim(), lat: m.lat, lng: m.lng } : null);

/** Everything worth remembering up to `today` (YYYY-MM-DD), newest first. */
export function memoryTimeline(world: World, today: string): MemoryItem[] {
  const out: MemoryItem[] = [];

  for (const m of world.memories ?? []) {
    out.push(blank({
      key: 'memory:' + m.id, source: 'memory', kind: m.kind, day: m.day, end_day: m.end_day, title: m.title, note: m.note,
      photos: m.photos, by: m.created_by, ref: m.id,
      place: m.lat != null || m.place_name.trim() ? { name: m.place_name.trim(), lat: m.lat, lng: m.lng } : null,
    }));
  }

  const completed = world.missions
    .filter((m) => m.status === 'completed')
    .map((m) => ({ m, at: m.completed_at ?? m.updated_at }))
    .sort((a, b) => Date.parse(a.at) - Date.parse(b.at));
  completed.forEach(({ m, at }, i) => {
    const day = localDay(at);
    out.push(blank({
      key: 'mission:' + m.id, source: 'mission', kind: MISSION_KIND[m.category] ?? 'fun', day, title: m.title, note: m.proof_note,
      photos: m.proof_path ? [m.proof_path] : [], place: missionPlace(m), by: m.submitted_by, ref: m.id,
    }));
    if (COUNTS.includes(i + 1)) out.push(blank({ key: 'missions:' + (i + 1), source: 'missions', kind: 'milestone', day, n: i + 1, ref: m.id }));
  });

  for (const d of world.dailies) {
    if (!d.proof_path) continue;
    out.push(blank({ key: 'daily:' + d.id, source: 'daily', kind: 'fun', day: d.day, title: d.challenge_key, photos: [d.proof_path], by: d.user_id, ref: d.id }));
  }

  for (const g of world.futures ?? []) {
    if (!g.done_at) continue;
    out.push(blank({ key: 'future:' + g.id, source: 'future', kind: g.icon === 'plane' ? 'trip' : 'milestone', day: localDay(g.done_at), title: g.title, note: g.note, ref: g.id }));
  }

  for (const g of world.goals ?? []) {
    if (!g.done_at || g.owner !== null) continue;
    out.push(blank({ key: 'savings:' + g.id, source: 'savings', kind: 'milestone', day: localDay(g.done_at), title: g.title, ref: g.id }));
  }

  for (const d of world.decisions ?? []) {
    if (!d.decided_at || !d.final_option_id) continue;
    const o = world.decisionOptions?.find((x) => x.id === d.final_option_id);
    out.push(blank({
      key: 'decision:' + d.id, source: 'decision', kind: 'milestone', day: localDay(d.decided_at), title: d.title,
      detail: o?.title ?? '', note: d.final_note, by: d.decided_by, ref: d.id,
    }));
  }

  const start = world.crew.started_on;
  if (start && start <= today) {
    out.push(blank({ key: 'together', source: 'together', kind: 'milestone', day: start }));
    for (let y = 1; sameDate(start, y) <= today; y++) {
      out.push(blank({ key: 'anniversary:' + y, source: 'anniversary', kind: 'milestone', day: sameDate(start, y), n: y }));
    }
    for (const n of [100, 500, ...Array.from({ length: 30 }, (_, i) => (i + 1) * 1000)]) {
      const day = addDays(start, n);
      if (day > today) break;
      out.push(blank({ key: 'days:' + n, source: 'days', kind: 'milestone', day, n }));
    }
  }

  return out.sort((a, b) => (a.day === b.day ? RANK[a.source] - RANK[b.source] || a.title.localeCompare(b.title) : a.day < b.day ? 1 : -1));
}

export type MemoryFilter = 'all' | 'photos' | 'date' | 'trip' | 'milestone' | 'missions';
export const MEMORY_FILTERS: MemoryFilter[] = ['all', 'photos', 'date', 'trip', 'milestone', 'missions'];

/** One place: by its name when it has one, else by where the pin is (about 100 m). */
export function placeKey(i: MemoryItem): string | null {
  if (!i.place) return null;
  if (i.place.name) return 'n:' + i.place.name.toLocaleLowerCase();
  return i.place.lat != null && i.place.lng != null ? `p:${i.place.lat.toFixed(3)},${i.place.lng.toFixed(3)}` : null;
}

export function filterMemories(items: MemoryItem[], f: MemoryFilter, place?: string | null): MemoryItem[] {
  return items.filter((i) => {
    if (place && placeKey(i) !== place) return false;
    if (f === 'all') return true;
    if (f === 'photos') return i.photos.length > 0;
    if (f === 'missions') return i.source === 'mission' || i.source === 'daily';
    return i.kind === f;
  });
}

export interface MemoryPlace { key: string; name: string; lat: number | null; lng: number | null; count: number; last: string; photo: string | null; latest: MemoryItem }

/** The places of the timeline, the most remembered first. */
export function memoryPlaces(items: MemoryItem[]): MemoryPlace[] {
  const by = new Map<string, MemoryItem[]>();
  for (const i of items) {
    const k = placeKey(i);
    if (k) by.set(k, [...(by.get(k) ?? []), i]);
  }
  return [...by.entries()].map(([key, list]) => {
    const pinned = list.find((i) => i.place!.lat != null);
    return {
      key, name: (pinned ?? list[0]).place!.name, lat: pinned?.place!.lat ?? null, lng: pinned?.place!.lng ?? null,
      count: list.length, last: list[0].day, photo: list.find((i) => i.photos.length)?.photos[0] ?? null, latest: list[0],
    };
  }).sort((a, b) => b.count - a.count || (a.last < b.last ? 1 : a.last > b.last ? -1 : 0));
}

/** This date in earlier years. */
export function onThisDay(items: MemoryItem[], today: string): MemoryItem[] {
  const md = today.slice(5);
  return items.filter((i) => i.day.slice(5) === md && i.day < today);
}

/** Month groups (YYYY-MM), in the order of the items. */
export function monthsOf(items: MemoryItem[]): { month: string; items: MemoryItem[] }[] {
  const out: { month: string; items: MemoryItem[] }[] = [];
  for (const i of items) {
    const month = i.day.slice(0, 7);
    if (out.at(-1)?.month === month) out.at(-1)!.items.push(i);
    else out.push({ month, items: [i] });
  }
  return out;
}

/** The Safehouse frame: the chosen photo, else the latest photo of the timeline. */
export function framePhoto(world: World, items: MemoryItem[]): string | null {
  return world.crew.frame_photo ?? items.find((i) => i.photos.length)?.photos[0] ?? null;
}
