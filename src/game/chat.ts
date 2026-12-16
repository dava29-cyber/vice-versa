// The couple's chat: how the list of messages is laid out, what counts as unread, and where a card leads.
// The rules for who may write what live in the database (supabase/migrations/2026-12-19-chat.sql).
import type { CardType, ChatMessage, ChatRead, World } from './types';

export type ChatRow = { kind: 'day'; day: string } | { kind: 'msg'; m: ChatMessage; first: boolean; last: boolean };

/** Messages from the same person less than this far apart sit together as one run of bubbles. */
const RUN_MS = 5 * 60_000;

const localDay = (iso: string, tz: string) =>
  new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(iso));

const byTime = (a: ChatMessage, b: ChatMessage) => Date.parse(a.created_at) - Date.parse(b.created_at) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

/** Oldest first, with a day row before each new day, and each bubble marked as the first or last of its run. */
export function layoutChat(msgs: ChatMessage[], tz?: string): ChatRow[] {
  const zone = tz || Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';
  const list = [...msgs].sort(byTime);
  const days = list.map((m) => localDay(m.created_at, zone));
  const joins = (i: number) =>
    i > 0 && days[i] === days[i - 1] && list[i].sender === list[i - 1].sender &&
    Date.parse(list[i].created_at) - Date.parse(list[i - 1].created_at) < RUN_MS;
  const rows: ChatRow[] = [];
  list.forEach((m, i) => {
    if (i === 0 || days[i] !== days[i - 1]) rows.push({ kind: 'day', day: days[i] });
    rows.push({ kind: 'msg', m, first: !joins(i), last: !joins(i + 1) || i === list.length - 1 });
  });
  return rows;
}

/** The partner's messages I have not read yet (as chat_unread() counts them). */
export function unreadCount(msgs: ChatMessage[], me: string, lastRead: string): number {
  const since = Date.parse(lastRead) || 0;
  return msgs.filter((m) => m.sender !== me && !m.deleted_at && Date.parse(m.created_at) > since).length;
}

/** Two ticks: the partner has read up to this message. */
export function seenBy(m: ChatMessage, partnerRead: ChatRead | undefined): boolean {
  return !!partnerRead && Date.parse(partnerRead.last_read_at) >= Date.parse(m.created_at);
}

const version = (m: ChatMessage) => Math.max(Date.parse(m.created_at) || 0, Date.parse(m.edited_at ?? '') || 0, Date.parse(m.deleted_at ?? '') || 0);

/** One copy per message, the latest change winning (on a tie, the copy from `b`), oldest first. */
export function mergeMessages(a: ChatMessage[], b: ChatMessage[]): ChatMessage[] {
  const out = new Map<string, ChatMessage>();
  for (const m of [...a, ...b]) {
    const had = out.get(m.id);
    if (!had || version(m) >= version(had)) out.set(m.id, m);
  }
  return [...out.values()].sort(byTime);
}

/** Where a card opens, or null when its object is gone or not yours to see (as chat_card_ok() rules). */
export function cardTarget(t: CardType, id: string, w: World): string | null {
  const find = <T extends { id: string }>(xs: T[] | undefined) => (xs ?? []).find((x) => x.id === id);
  switch (t) {
    case 'plan': {
      const e = find(w.events);
      return e ? `/?tab=jobs&calendar&day=${e.day}` : null;
    }
    case 'mission': {
      const m = find(w.missions);
      return m && !(m.is_secret && !m.unlocked_at) ? `/?mission=${id}` : null;
    }
    case 'place': return find(w.places) ? `/?tab=map&place=${id}` : null;
    case 'memory': return find(w.memories) ? `/?memories&memory=${id}` : null;
    case 'game': return find(w.games) ? `/?game=${id}` : null;
    case 'gift': {
      const g = find(w.gifts);
      return g && !(g.surprise && !g.unlocked_at) ? '/?tab=progress' : null;
    }
    case 'goal': {
      const g = find(w.goals);
      return g && !g.owner ? '/?tab=bank' : null;
    }
    case 'decision': return find(w.decisions) ? '/?tab=phone&decide' : null;
    case 'future': return find(w.futures) ? '/?tab=progress&future' : null;
    default: return null;
  }
}
