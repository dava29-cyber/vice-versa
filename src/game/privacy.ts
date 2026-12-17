// Privacy helpers shared by the store, the map and the Privacy screen. The server applies the same
// rounding (supabase/schema.sql, profiles_location_guard), so an old or tampered phone can't do better.
import type { ChatMessage, LocationLevel, Profile, World } from './types';

type Point = { lat: number; lng: number };

/** Round half away from zero to `step`, the way Postgres round(numeric) does. */
function snap(x: number, step: number): number {
  const n = Math.sign(x) * Math.round(Math.abs(x) / step);
  return Number((n * step).toFixed(2));
}

export function levelOf(p: Pick<Profile, 'share_location'> & { location_level?: LocationLevel }): LocationLevel {
  return p.location_level ?? (p.share_location ? 'precise' : 'city');
}

/** About 2 km: enough to say "in the neighbourhood", not which building. */
export function roundApprox(p: Point): Point {
  return { lat: snap(p.lat, 0.02), lng: snap(p.lng, 0.02) };
}

/** About 1 km: a city's centre point. */
export function roundCity(p: Point): Point {
  return { lat: snap(p.lat, 0.01), lng: snap(p.lng, 0.01) };
}

const ZONE = /^[A-Za-z_]+(\/[A-Za-z0-9_+-]+)*$/;

/** A real IANA zone name this device knows (and the server's format check accepts). */
export function isTimeZone(z: string | null | undefined): z is string {
  if (!z || z.length > 64 || !ZONE.test(z)) return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: z });
    return true;
  } catch {
    return false;
  }
}

/** This phone's zone, or null if the browser won't say. */
export function deviceTimeZone(): string | null {
  try {
    const z = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return isTimeZone(z) ? z : null;
  } catch {
    return null;
  }
}

/** Everything the app shows me, as one JSON document: my own profile in full, the couple's shared
 *  records, and only my partner's id and name (their location and city are theirs to download). */
export function exportMine(w: World, me: string, now = new Date(), chat: ChatMessage[] = []): object {
  const mine = w.profiles.find((p) => p.id === me) ?? null;
  const partner = w.profiles.find((p) => p.id !== me);
  return {
    app: 'Vice Versa',
    exported_at: now.toISOString(),
    me: mine,
    partner: partner ? { id: partner.id, name: partner.name } : null,
    crew: w.crew,
    missions: w.missions,
    events: w.events,
    money: w.money,
    savings: w.savings,
    places: w.places,
    gifts: w.gifts,
    shop: w.shop,
    purchases: w.purchases,
    room: w.room,
    games: w.games,
    dailies: w.dailies,
    money_categories: w.categories ?? [],
    budgets: w.budgets ?? [],
    recurring: w.recurring ?? [],
    savings_goals: w.goals ?? [],
    goal_moves: w.goalMoves ?? [],
    tasks: w.tasks ?? [],
    task_lists: w.lists ?? [],
    future_goals: w.futures ?? [],
    decisions: w.decisions ?? [],
    decision_options: w.decisionOptions ?? [],
    // my own answers only: my partner's are theirs to download
    decision_answers: (w.decisionAnswers ?? []).filter((a) => a.user_id === me),
    memories: w.memories ?? [],
    // the messages I wrote (the chat is not in the world: the caller reads it with collectChat)
    chat_messages: chat.filter((m) => m.sender === me),
  };
}

/** The whole conversation, oldest first, read a page at a time from the newest back. */
export async function collectChat(page: (before?: string, limit?: number) => Promise<{ messages: ChatMessage[] }>, limit = 200): Promise<ChatMessage[]> {
  const out: ChatMessage[] = [];
  let before: string | undefined;
  for (let i = 0; i < 1000; i++) {
    const { messages } = await page(before, limit);
    out.unshift(...messages);
    if (messages.length < limit) break;
    before = messages[0].created_at;
  }
  return out;
}

type LocFields = { share_location: boolean; location_level?: LocationLevel; lat: number | null; lng: number | null; location_at: string | null };

/** The location rules of profiles_location_guard (supabase/schema.sql), for the demo and for tests. */
export function guardLocation<T extends LocFields>(next: T, prev: LocFields): T {
  const out = { ...next };
  if (out.share_location !== prev.share_location && levelOf(out) === levelOf(prev) && out.location_level === prev.location_level) {
    out.location_level = out.share_location ? 'precise' : 'city';
  }
  const level = levelOf(out);
  out.location_level = level;
  out.share_location = level !== 'city';
  if (level === 'city') {
    out.lat = null; out.lng = null; out.location_at = null;
  } else if (level === 'approx' && out.lat != null && out.lng != null) {
    Object.assign(out, roundApprox({ lat: out.lat, lng: out.lng }));
  }
  return out;
}
