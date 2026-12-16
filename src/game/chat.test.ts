import { describe, expect, it } from 'vitest';
import { A, B, mkMission, mkWorld } from './fixtures';
import { cardTarget, layoutChat, mergeMessages, seenBy, unreadCount } from './chat';
import type { CalEvent, ChatMessage, SavingsGoal } from './types';

let n = 0;
const msg = (p: Partial<ChatMessage> = {}): ChatMessage => ({
  id: `c${++n}`, crew_id: 'c1', sender: A, body: 'hi', media: null, media_kind: null, media_w: null, media_h: null,
  reply_to: null, card_type: null, card_id: null, system: null, client_id: null,
  created_at: '2026-12-16T15:00:00.000Z', edited_at: null, deleted_at: null, ...p,
});
const at = (iso: string, p: Partial<ChatMessage> = {}) => msg({ created_at: iso, ...p });

describe('layoutChat', () => {
  it('puts a day row before each new day, in New York time', () => {
    // 23:30 and 00:30 New York time are two different days, though both are the same UTC day
    const rows = layoutChat([at('2026-12-17T04:30:00Z'), at('2026-12-17T05:30:00Z')], 'America/New_York');
    expect(rows.map((r) => r.kind)).toEqual(['day', 'msg', 'day', 'msg']);
    expect(rows[0]).toEqual({ kind: 'day', day: '2026-12-16' });
    expect(rows[2]).toEqual({ kind: 'day', day: '2026-12-17' });
  });

  it('keeps oldest first whatever order it gets', () => {
    const rows = layoutChat([at('2026-12-16T15:02:00Z', { id: 'b' }), at('2026-12-16T15:00:00Z', { id: 'a' })]);
    expect(rows.filter((r) => r.kind === 'msg').map((r) => (r.kind === 'msg' ? r.m.id : ''))).toEqual(['a', 'b']);
  });

  it('groups a run within five minutes and splits after a six-minute gap', () => {
    const rows = layoutChat([
      at('2026-12-16T15:00:00Z'), at('2026-12-16T15:02:00Z'), at('2026-12-16T15:04:00Z'),
      at('2026-12-16T15:10:00Z'),
    ]).filter((r) => r.kind === 'msg');
    expect(rows.map((r) => (r.kind === 'msg' ? [r.first, r.last] : null))).toEqual([
      [true, false], [false, false], [false, true],
      [true, true],
    ]);
  });

  it('a different sender starts a new run', () => {
    const rows = layoutChat([at('2026-12-16T15:00:00Z'), at('2026-12-16T15:01:00Z', { sender: B })]).filter((r) => r.kind === 'msg');
    expect(rows.map((r) => (r.kind === 'msg' ? [r.first, r.last] : null))).toEqual([[true, true], [true, true]]);
  });
});

describe('unread and seen', () => {
  it('counts only the partner’s messages after my last read, not deleted ones', () => {
    const list = [
      at('2026-12-16T15:00:00Z', { sender: B }),
      at('2026-12-16T16:00:00Z', { sender: B }),
      at('2026-12-16T16:05:00Z', { sender: A }),
      at('2026-12-16T16:06:00Z', { sender: B, deleted_at: '2026-12-16T16:07:00Z', body: '' }),
    ];
    expect(unreadCount(list, A, '2026-12-16T15:30:00Z')).toBe(1);
  });

  it('two ticks once the partner has read up to the message', () => {
    const m = at('2026-12-16T15:00:00Z');
    const read = (t: string) => ({ user_id: B, crew_id: 'c1', last_read_at: t, active_until: null });
    expect(seenBy(m, read('2026-12-16T15:00:00Z'))).toBe(true);
    expect(seenBy(m, read('2026-12-16T14:59:59Z'))).toBe(false);
    expect(seenBy(m, undefined)).toBe(false);
  });
});

describe('mergeMessages', () => {
  it('keeps one copy per id, the edited one, sorted by time', () => {
    const a = at('2026-12-16T15:00:00Z', { id: 'x', body: 'helo' });
    const edited = { ...a, body: 'hello', edited_at: '2026-12-16T15:01:00Z' };
    const b = at('2026-12-16T14:00:00Z', { id: 'y' });
    const out = mergeMessages([edited, b], [a]);
    expect(out.map((m) => m.id)).toEqual(['y', 'x']);
    expect(out[1].body).toBe('hello');
    expect(mergeMessages([a], [edited])[0].body).toBe('hello');
  });
});

describe('cardTarget', () => {
  const ev = { id: 'e1', crew_id: 'c1', created_by: A, title: 'Dinner', day: '2026-12-30', at_time: null, yearly: false, place_id: null, note: '', created_at: '' } as CalEvent;
  const goal = (owner: string | null) => ({ id: 'g1', crew_id: 'c1', owner, title: 'Trip', target: 100 }) as SavingsGoal;

  it('a plan opens its day in the calendar', () => {
    expect(cardTarget('plan', 'e1', mkWorld({ events: [ev] }))).toContain('calendar&day=2026-12-30');
  });
  it('a deleted plan leads nowhere', () => {
    expect(cardTarget('plan', 'e1', mkWorld())).toBeNull();
  });
  it('a personal goal or a locked secret is not shown', () => {
    expect(cardTarget('goal', 'g1', mkWorld({ goals: [goal(A)] }))).toBeNull();
    expect(cardTarget('goal', 'g1', mkWorld({ goals: [goal(null)] }))).toBe('/?tab=bank');
    expect(cardTarget('mission', 'm9', mkWorld({ missions: [mkMission({ id: 'm9', is_secret: true })] }))).toBeNull();
    expect(cardTarget('mission', 'm9', mkWorld({ missions: [mkMission({ id: 'm9' })] }))).toBe('/?mission=m9');
  });
});
