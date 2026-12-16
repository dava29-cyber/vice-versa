// Notifications: the same rules the database triggers follow (supabase/migrations/2026-12-18-activity.sql),
// used by the demo, which has no database. Live, only the server writes the feed.
import type { Activity, ActivityCategory, ActivityKind, ActivityLevel, Crew, Profile } from './types';

export const KIND_META: Record<ActivityKind, { category: ActivityCategory; level: ActivityLevel }> = {
  'plan.added': { category: 'plans', level: 'regular' },
  'plan.moved': { category: 'plans', level: 'regular' }, // important when today or tomorrow
  'plan.edited': { category: 'plans', level: 'minor' },
  'plan.cancelled': { category: 'plans', level: 'regular' }, // important when today or tomorrow
  'date.invited': { category: 'plans', level: 'important' },
  'date.yes': { category: 'plans', level: 'important' },
  'date.no': { category: 'plans', level: 'important' },
  'savings.updated': { category: 'money', level: 'regular' },
  'goal.added': { category: 'money', level: 'regular' },
  'goal.done': { category: 'money', level: 'regular' },
  'goal.moved': { category: 'money', level: 'regular' },
  'bill.added': { category: 'money', level: 'regular' },
  'future.added': { category: 'life', level: 'regular' },
  'future.done': { category: 'life', level: 'regular' },
  'future.edited': { category: 'life', level: 'minor' },
  'decision.added': { category: 'life', level: 'regular' },
  'decision.answered': { category: 'life', level: 'regular' },
  'decision.revealed': { category: 'life', level: 'regular' },
  'decision.made': { category: 'life', level: 'regular' },
  'task.assigned': { category: 'life', level: 'regular' },
  'task.done': { category: 'life', level: 'minor' },
  'memory.added': { category: 'memories', level: 'regular' },
  'memory.edited': { category: 'memories', level: 'minor' },
  'safehouse.added': { category: 'play', level: 'regular' },
  'mission.new': { category: 'play', level: 'important' },
  'game.invited': { category: 'play', level: 'regular' },
  // the chat has its own badge: these lines send the push and never show under the bell
  'chat.message': { category: 'chat', level: 'important' },
  'chat.reacted': { category: 'chat', level: 'minor' },
};

export const CATEGORIES: ActivityCategory[] = ['plans', 'money', 'life', 'memories', 'play', 'chat'];
const GROUP_MS = 10 * 60_000;

export type NewActivity = Pick<Activity, 'crew_id' | 'recipient' | 'actor' | 'kind' | 'category' | 'level' | 'ref_table' | 'ref_id' | 'data' | 'group_key'>;
export interface ActivityCtx {
  crew: Crew;
  profiles: Profile[];
  actor: string;
  now: Date;
  /** the couple's savings snapshots before this change, for "+$400 since last time" */
  savings?: { id: string; owner: string | null; balance: number; day: string; created_at?: string }[];
  /** the savings goal a move goes to */
  goal?: { id: string; owner: string | null; title: string };
  /** the chat message a reaction is on */
  message?: { id: string; sender: string | null; body: string };
}
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = Record<string, any>;

const partnerOf = (ctx: ActivityCtx, who: string) => ctx.profiles.find((p) => p.id !== who && p.crew_id === ctx.crew.id)?.id ?? null;

/** Today or tomorrow, as the person who gets the line sees the calendar. */
export function isSoon(day: string, tz: string | null | undefined, now: Date): boolean {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: tz || 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  const tomorrow = new Date(Date.parse(today + 'T12:00:00Z') + 86_400_000).toISOString().slice(0, 10);
  return day === today || day === tomorrow;
}

export function activityFromChange(table: string, before: Row | null, after: Row | null, ctx: ActivityCtx): NewActivity[] {
  const r = after ?? before;
  if (!r) return [];
  const out: NewActivity[] = [];
  const actor = ctx.actor;
  const them = partnerOf(ctx, actor);
  const add = (recipient: string | null | undefined, kind: ActivityKind, ref_table: string, ref_id: string | null, data: Row, group_key: string | null = null, level?: ActivityLevel) => {
    if (!recipient || recipient === actor) return;
    const meta = KIND_META[kind];
    out.push({ crew_id: ctx.crew.id, recipient, actor, kind, category: meta.category, level: level ?? meta.level, ref_table, ref_id, data, group_key });
  };
  const tzOf = (id: string | null) => ctx.profiles.find((p) => p.id === id)?.time_zone;
  const changed = (keys: string[]) => !!before && !!after && keys.some((k) => JSON.stringify(before[k] ?? null) !== JSON.stringify(after[k] ?? null));
  const content = (b: Row, a: Row) => {
    const strip = ({ updated_at: _u, created_by: _c, ...rest }: Row) => JSON.stringify(rest);
    return strip(b) !== strip(a);
  };

  switch (table) {
    case 'events': {
      const d = { title: r.title, day: r.day, at_time: r.at_time ?? null };
      if (!before && after) {
        if (after.invite === 'pending') add(after.invitee, 'date.invited', 'events', r.id, d);
        else add(them, 'plan.added', 'events', r.id, d);
      } else if (before && !after) {
        add(them, 'plan.cancelled', 'events', r.id, d, null, isSoon(before.day, tzOf(them), ctx.now) ? 'important' : 'regular');
      } else if (before && after) {
        if (before.invite === 'pending' && (after.invite === 'yes' || after.invite === 'no')) {
          add(after.created_by, after.invite === 'yes' ? 'date.yes' : 'date.no', 'events', r.id, { ...d, note: after.invite_note ?? '' });
        }
        if (changed(['day', 'at_time'])) {
          const soon = isSoon(before.day, tzOf(them), ctx.now) || isSoon(after.day, tzOf(them), ctx.now);
          add(them, 'plan.moved', 'events', r.id, { ...d, from_day: before.day, from_time: before.at_time ?? null }, soon ? null : `plan:${r.id}`, soon ? 'important' : 'regular');
        } else if (changed(['title', 'note', 'place_id'])) {
          add(them, 'plan.edited', 'events', r.id, d, `plan:${r.id}`);
        }
      }
      break;
    }
    case 'savings_snapshots': {
      if (!after || after.owner) break;
      if (before && Number(before.balance) === Number(after.balance)) break;
      const key = (x: Row) => `${x.day}|${x.created_at ?? ''}`;
      const prev = (ctx.savings ?? [])
        .filter((s) => !s.owner && s.id !== after.id && key(s) < key(after))
        .sort((x, y) => (key(x) < key(y) ? 1 : -1))[0];
      add(them, 'savings.updated', 'savings_snapshots', r.id, { balance: Number(after.balance), delta: prev ? Number(after.balance) - Number(prev.balance) : null }, 'savings');
      break;
    }
    case 'savings_goals': {
      if (!after || after.owner) break;
      const d = { title: after.title, target: Number(after.target) };
      if (!before) add(them, 'goal.added', 'savings_goals', r.id, d);
      else if (after.done_at && !before.done_at) add(them, 'goal.done', 'savings_goals', r.id, d);
      break;
    }
    case 'goal_moves': {
      if (before || !after || !ctx.goal || ctx.goal.owner) break;
      add(them, 'goal.moved', 'savings_goals', ctx.goal.id, { title: ctx.goal.title, amount: Number(after.amount) }, `goal:${ctx.goal.id}`);
      break;
    }
    case 'recurring':
      if (!before && after && !after.owner) add(them, 'bill.added', 'recurring', r.id, { title: after.name, amount: Number(after.amount), kind: after.kind });
      break;
    case 'future_goals': {
      if (!after) break;
      const d = { title: after.title };
      if (!before) add(them, 'future.added', 'future_goals', r.id, d);
      else if (after.done_at && !before.done_at) add(them, 'future.done', 'future_goals', r.id, d);
      else if (content(before, after)) add(them, 'future.edited', 'future_goals', r.id, d, `future:${r.id}`);
      break;
    }
    case 'decisions': {
      if (!after) break;
      const d = { title: after.title };
      if (!before) add(them, 'decision.added', 'decisions', r.id, d);
      else if (after.decided_at && !before.decided_at) add(them, 'decision.made', 'decisions', r.id, d);
      else if ((after.answered ?? []).includes(actor) && !(before.answered ?? []).includes(actor)) add(them, (after.answered ?? []).length >= 2 ? 'decision.revealed' : 'decision.answered', 'decisions', r.id, d);
      break;
    }
    case 'tasks': {
      if (!after) break;
      const d = { title: after.title };
      if (after.assignee && after.assignee !== actor && (!before || before.assignee !== after.assignee)) add(after.assignee, 'task.assigned', 'tasks', r.id, d);
      if (before && after.done_at && !before.done_at && after.created_by !== actor) add(after.created_by, 'task.done', 'tasks', r.id, d);
      break;
    }
    case 'memories': {
      if (!after) break;
      const d = { title: after.title, day: after.day };
      if (!before) add(them, 'memory.added', 'memories', r.id, d);
      else if (content(before, after)) add(them, 'memory.edited', 'memories', r.id, d, `memory:${r.id}`);
      break;
    }
    case 'room_items':
      if (!before && after) add(them, 'safehouse.added', 'room_items', r.id, { item: after.item_key });
      break;
    case 'missions':
      if (!before && after && after.assignee && !(after.is_secret && !after.unlocked_at)) add(after.assignee, 'mission.new', 'missions', r.id, { title: after.title });
      break;
    case 'game_matches':
      if (!before && after && after.mode !== 'solo') add(them, 'game.invited', 'game_matches', r.id, { game: after.game });
      break;
    case 'chat_messages':
      // the invitation card and its answer already have their own lines
      if (!before && after && !after.system && after.sender) {
        add(partnerOf(ctx, after.sender), 'chat.message', 'chat_messages', r.id,
          { text: String(after.body ?? '').slice(0, 100), media_kind: after.media_kind ?? null, card_type: after.card_type ?? null }, 'chat');
      }
      break;
    case 'chat_reactions': {
      const m = ctx.message;
      if (!after || !m || m.id !== after.message_id || (before && before.emoji === after.emoji)) break;
      if (m.sender && m.sender !== after.user_id) {
        add(m.sender, 'chat.reacted', 'chat_messages', m.id, { emoji: after.emoji, text: m.body.slice(0, 60) }, `react:${m.id}`);
      }
      break;
    }
  }
  return out;
}

/** Add a line to the feed as the server does: an unread line with the same group, under ten minutes old, takes it. */
export function addActivity(list: Activity[], a: NewActivity, now: Date, id?: string): Activity[] {
  const iso = now.toISOString();
  if (a.group_key) {
    const i = list.findIndex((x) => x.recipient === a.recipient && x.group_key === a.group_key && !x.read_at && now.getTime() - Date.parse(x.updated_at) < GROUP_MS);
    if (i >= 0) {
      const hit = { ...list[i], count: list[i].count + 1, data: a.data, kind: a.kind, level: a.level, updated_at: iso };
      return [hit, ...list.slice(0, i), ...list.slice(i + 1)];
    }
  }
  const line: Activity = { ...a, id: id ?? `${now.getTime()}-${Math.random().toString(36).slice(2, 8)}`, count: 1, created_at: iso, updated_at: iso, read_at: null };
  return [line, ...list];
}

/** The bell's count: chat lines have the chat's own badge. */
export const unreadCount = (list: Activity[] | undefined) => (list ?? []).filter((a) => !a.read_at && a.category !== 'chat').length;
