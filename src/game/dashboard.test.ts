import { describe, expect, it } from 'vitest';
import { A, B, mkMission, mkWorld } from './fixtures';
import { todayPlan } from './dashboard';
import type { CalEvent, Decision, FutureGoal, Recurring, Task } from './types';
import type { GameMatch } from '../arcade/types';

let n = 0;
const task = (p: Partial<Task> = {}): Task => ({
  id: 't' + ++n, crew_id: 'c1', created_by: A, list_id: null, title: 'Laundry', note: '', assignee: null,
  due_day: null, at_time: null, repeat: 'none', repeat_anchor: null, remind: false, done_at: null, done_by: null,
  last_done_on: null, last_done_by: null, mission_id: null, created_at: '2026-12-01T10:00:00Z', updated_at: '', ...p,
});
const bill = (p: Partial<Recurring> = {}): Recurring => ({
  id: 'r' + ++n, crew_id: 'c1', user_id: A, owner: null, kind: 'spent', name: 'Rent', amount: 2400, category: 'rent',
  cadence: 'monthly', first_due: '2026-12-16', end_day: null, paid_through: null, remind: true, created_at: '', updated_at: '', ...p,
});
const game = (p: Partial<GameMatch> = {}): GameMatch => ({
  id: 'g' + ++n, crew_id: 'c1', game: 'pool', mode: 'duel', created_by: B, opponent: A, status: 'active', turn: A, state: {},
  last_move: null, seq: 1, winner: null, score: null, created_at: '', updated_at: '', ...p,
});
const decision = (p: Partial<Decision> = {}): Decision => ({
  id: 'd' + ++n, crew_id: 'c1', created_by: B, title: 'Couch', note: '', due_day: null, answered: [B], final_option_id: null,
  final_note: '', decided_at: null, decided_by: null, created_at: '', updated_at: '', ...p,
});
const TODAY = '2026-12-16';

describe('what needs me', () => {
  it('counts only what is mine to do, most pressing first', () => {
    const w = mkWorld({
      missions: [
        mkMission({ status: 'offered', created_by: B, assignee: A }),
        mkMission({ status: 'offered', created_by: A, assignee: B }), // mine to wait for, not to do
        mkMission({ status: 'review', created_by: A, assignee: B, submitted_by: B }), // I approve
        mkMission({ status: 'review', created_by: B, assignee: A, submitted_by: A }), // B approves
      ],
      decisions: [decision(), decision({ answered: [A] }), decision({ answered: [A, B] })],
      tasks: [
        task({ due_day: '2026-12-15' }), // late, either of us
        task({ due_day: TODAY, assignee: A }),
        task({ due_day: TODAY, assignee: B }), // the partner's
        task({ due_day: '2026-12-17' }), // tomorrow
        task({ due_day: '2026-12-14', done_at: '2026-12-14T10:00:00Z' }), // done
        task({ due_day: TODAY, list_id: 'l1' }), // a list item
      ],
      recurring: [
        bill({ first_due: '2026-12-10' }), // shared, late
        bill({ owner: B, first_due: TODAY }), // the partner's own bill
        bill({ owner: A, first_due: TODAY, kind: 'made', name: 'Salary' }), // my income, due today
        bill({ first_due: '2026-12-20' }),
      ],
      games: [game(), game({ turn: B }), game({ status: 'invited', turn: null, opponent: A, created_by: B })],
    });
    const p = todayPlan(w, A, TODAY);
    expect(p.needs).toEqual([
      { kind: 'offered', n: 1, late: false },
      { kind: 'review', n: 1, late: false },
      { kind: 'decide', n: 1, late: false },
      { kind: 'tasks', n: 2, late: true },
      { kind: 'bills', n: 2, late: true },
      { kind: 'arcade', n: 2, late: false },
    ]);
  });

  it('counts date invitations waiting for my answer, not mine to the partner nor past or answered ones', () => {
    const ev = (p: Partial<CalEvent>): CalEvent => ({ id: 'e' + Math.random(), crew_id: 'c', created_by: B, title: 'Date', day: TODAY, at_time: null, yearly: false, place_id: null, note: '', created_at: '', ...p });
    const w = mkWorld({
      events: [
        ev({ invitee: A, invite: 'pending' }),
        ev({ invitee: A, invite: 'pending', day: '2026-12-20' }),
        ev({ invitee: A, invite: 'pending', day: '2026-12-10' }), // in the past
        ev({ invitee: A, invite: 'yes' }), // answered
        ev({ created_by: A, invitee: B, invite: 'pending' }), // mine, to the partner
      ],
    });
    expect(todayPlan(w, A, TODAY).needs).toEqual([{ kind: 'invites', n: 2, late: false }]);
  });

  it('is empty on a calm day', () => {
    expect(todayPlan(mkWorld(), A, TODAY).needs).toEqual([]);
  });
});

describe('today and next', () => {
  it('lists today’s events, deadlines and the anniversary; tasks and bills stay in “needs you”', () => {
    const w = mkWorld({
      crew: { ...mkWorld().crew, started_on: '2024-12-16' },
      events: [
        { id: 'e1', crew_id: 'c1', created_by: A, title: 'Dinner', day: TODAY, at_time: '20:00', yearly: false, place_id: null, note: '', created_at: '' },
        { id: 'e2', crew_id: 'c1', created_by: A, title: 'Knicks', day: '2026-12-20', at_time: '19:30', yearly: false, place_id: null, note: '', created_at: '' },
      ],
      missions: [mkMission({ status: 'active', title: 'Flowers', deadline: '2026-12-16T18:00:00' })],
      tasks: [task({ due_day: TODAY })],
      recurring: [bill({ first_due: TODAY })],
      dailies: [{ id: 'x', crew_id: 'c1', user_id: A, day: TODAY, challenge_key: 'k', xp: 1, cash: 1, proof_path: null, created_at: '' }],
    });
    const p = todayPlan(w, A, TODAY);
    expect(p.today.map((i) => i.kind)).toEqual(['anniversary', 'mission', 'event']);
    expect(p.dailies.done).toBe(1);
    expect(p.dailies.total).toBeGreaterThanOrEqual(1);
    expect(p.soon?.day).toBe('2026-12-20');
  });

  it('picks the open goal with the nearest date', () => {
    const g = (p: Partial<FutureGoal>): FutureGoal => ({
      id: 'f' + ++n, crew_id: 'c1', created_by: A, title: 'Goal', note: '', icon: 'star', target_day: null, savings_goal_id: null, done_at: null, created_at: '', updated_at: '', ...p,
    });
    const w = mkWorld({
      futures: [g({ title: 'Someday' }), g({ title: 'Japan', target_day: '2027-05-01' }), g({ title: 'Done', target_day: '2027-01-01', done_at: '2026-12-01T00:00:00Z' }), g({ title: 'House', target_day: '2028-01-01' })],
      tasks: [task({ goal_id: undefined })],
    });
    expect(todayPlan(w, A, TODAY).future?.goal.title).toBe('Japan');
    expect(todayPlan(mkWorld({ futures: [g({ title: 'Someday' })] }), A, TODAY).future?.goal.title).toBe('Someday');
    expect(todayPlan(mkWorld(), A, TODAY).future).toBeNull();
  });
});
