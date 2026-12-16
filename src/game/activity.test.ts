import { describe, expect, it } from 'vitest';
import { activityFromChange, addActivity, KIND_META, unreadCount, type ActivityCtx } from './activity';
import type { Activity, Crew, Profile } from './types';

const A = 'alex', S = 'sam';
const crew = { id: 'c1' } as Crew;
const profiles = [{ id: A, crew_id: 'c1', time_zone: 'America/New_York' }, { id: S, crew_id: 'c1', time_zone: 'America/New_York' }] as Profile[];
const now = new Date('2026-12-16T15:00:00Z'); // 10:00 in New York
const ctx = (over: Partial<ActivityCtx> = {}): ActivityCtx => ({ crew, profiles, actor: A, now, ...over });
const ev = (over: Record<string, unknown> = {}) => ({ id: 'e1', crew_id: 'c1', created_by: A, title: 'Dinner', day: '2026-12-30', at_time: null, note: '', place_id: null, invitee: null, invite: null, invite_note: '', ...over });

describe('activity rules (as the database writes them)', () => {
  it('knows how loud each kind is', () => {
    expect(KIND_META['date.invited']).toEqual({ category: 'plans', level: 'important' });
    expect(KIND_META['plan.edited'].level).toBe('minor');
    expect(KIND_META['savings.updated']).toEqual({ category: 'money', level: 'regular' });
  });

  it('tells the partner, never the one who did it', () => {
    const out = activityFromChange('events', null, ev(), ctx());
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ recipient: S, actor: A, kind: 'plan.added', level: 'regular' });
  });

  it('a plan moved to tomorrow is important, to next month regular', () => {
    expect(activityFromChange('events', ev(), ev({ day: '2026-12-17' }), ctx())[0]).toMatchObject({ kind: 'plan.moved', level: 'important' });
    expect(activityFromChange('events', ev(), ev({ day: '2027-01-20' }), ctx())[0]).toMatchObject({ kind: 'plan.moved', level: 'regular' });
  });

  it('an invitation goes to the invitee, the answer back to who asked', () => {
    expect(activityFromChange('events', null, ev({ invitee: S, invite: 'pending' }), ctx())[0]).toMatchObject({ kind: 'date.invited', recipient: S, level: 'important' });
    const ans = activityFromChange('events', ev({ invitee: S, invite: 'pending' }), ev({ invitee: S, invite: 'no', invite_note: 'work' }), ctx({ actor: S }));
    expect(ans[0]).toMatchObject({ kind: 'date.no', recipient: A });
    expect(ans[0].data.note).toBe('work');
  });

  it('private money and personal things say nothing', () => {
    expect(activityFromChange('money_entries', null, { id: 'm', private: true, user_id: A }, ctx())).toEqual([]);
    expect(activityFromChange('savings_goals', null, { id: 'g', owner: A, user_id: A, title: 'Mine', target: 5 }, ctx())).toEqual([]);
    expect(activityFromChange('savings_snapshots', null, { id: 's', owner: A, user_id: A, balance: 10, day: '2026-12-16' }, ctx())).toEqual([]);
    expect(activityFromChange('missions', null, { id: 'x', created_by: A, assignee: S, is_secret: true, unlocked_at: null, title: 'Shh' }, ctx())).toEqual([]);
  });

  it('shared savings carry the change since the last update', () => {
    const prev = { id: 's0', owner: null, user_id: A, balance: 7800, day: '2026-12-10', created_at: '2026-12-10T00:00:00Z' };
    const out = activityFromChange('savings_snapshots', null, { id: 's1', owner: null, user_id: A, balance: 8200, day: '2026-12-16', created_at: '2026-12-16T00:00:00Z' }, ctx({ savings: [prev] }));
    expect(out[0].data).toEqual({ balance: 8200, delta: 400 });
  });
});

describe('the feed', () => {
  const base = () => activityFromChange('events', ev(), ev({ note: 'x' }), ctx())[0];

  it('repeats within ten minutes stay one line', () => {
    let list: Activity[] = [];
    for (let i = 0; i < 3; i++) list = addActivity(list, base(), new Date(now.getTime() + i * 60_000));
    expect(list).toHaveLength(1);
    expect(list[0].count).toBe(3);
  });

  it('a repeat eleven minutes later is a new line', () => {
    let list = addActivity([], base(), now);
    list = addActivity(list, base(), new Date(now.getTime() + 11 * 60_000));
    expect(list).toHaveLength(2);
  });

  it('three chat messages are one line, counted three times', () => {
    let list: Activity[] = [];
    for (let i = 0; i < 3; i++) {
      const m = { id: `c${i}`, crew_id: 'c1', sender: A, body: `hi ${i}`, media_kind: null, card_type: null, system: null };
      for (const l of activityFromChange('chat_messages', null, m, ctx())) list = addActivity(list, l, new Date(now.getTime() + i * 1000));
    }
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ kind: 'chat.message', category: 'chat', level: 'important', recipient: S, count: 3, group_key: 'chat' });
    expect(list[0].data).toEqual({ text: 'hi 2', media_kind: null, card_type: null });
  });

  it('an invitation card in the chat leaves no chat line (the invitation has its own)', () => {
    const m = { id: 'c9', crew_id: 'c1', sender: A, body: '', media_kind: null, card_type: 'plan', system: 'date.invited' };
    expect(activityFromChange('chat_messages', null, m, ctx())).toEqual([]);
  });

  it('a reaction tells the one who wrote the message, quietly', () => {
    const out = activityFromChange('chat_reactions', null, { id: 'r1', message_id: 'c1', user_id: S, emoji: '❤️' }, ctx({ actor: S, message: { id: 'c1', sender: A, body: 'see you' } }));
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ kind: 'chat.reacted', level: 'minor', recipient: A, group_key: 'react:c1', data: { emoji: '❤️', text: 'see you' } });
    expect(activityFromChange('chat_reactions', null, { id: 'r2', message_id: 'c1', user_id: A, emoji: '❤️' }, ctx({ message: { id: 'c1', sender: A, body: 'x' } }))).toEqual([]);
  });

  it('the bell does not count chat lines', () => {
    const chat = activityFromChange('chat_messages', null, { id: 'c1', crew_id: 'c1', sender: A, body: 'hi', media_kind: null, card_type: null, system: null }, ctx())[0];
    const list = addActivity(addActivity([], base(), now), chat, now);
    expect(list).toHaveLength(2);
    expect(unreadCount(list)).toBe(1);
  });

  it('read lines do not count', () => {
    let list = addActivity([], base(), now);
    list = addActivity(list, activityFromChange('events', null, ev({ id: 'e2' }), ctx())[0], now);
    list[0] = { ...list[0], read_at: now.toISOString() };
    expect(unreadCount(list)).toBe(1);
  });
});
