import { describe, expect, it } from 'vitest';
import { A, B, mkMission, mkWorld } from './fixtures';
import { futureView, unlinkedSavingsGoals } from './future';
import type { FutureGoal, SavingsGoal, Task } from './types';

let n = 0;
const fut = (p: Partial<FutureGoal> = {}): FutureGoal => ({
  id: 'f' + ++n, crew_id: 'c1', created_by: A, title: 'Our own place', note: '', icon: 'home', target_day: null,
  savings_goal_id: null, done_at: null, created_at: '2026-06-01T00:00:00Z', updated_at: '', ...p,
});
const ms = (goal_id: string, p: Partial<Task> = {}): Task => ({
  id: 't' + ++n, crew_id: 'c1', created_by: A, list_id: null, title: 'Step', note: '', assignee: null, due_day: null, at_time: null,
  repeat: 'none', repeat_anchor: null, remind: false, done_at: null, done_by: null, last_done_on: null, last_done_by: null,
  mission_id: null, goal_id, created_at: '2026-06-0' + (n % 9 + 1) + 'T00:00:00Z', updated_at: '', ...p,
});
const saving = (p: Partial<SavingsGoal> = {}): SavingsGoal => ({
  id: 'g' + ++n, crew_id: 'c1', user_id: A, owner: null, title: 'Deposit', target: 10000, target_day: null, tracks: 'set_aside',
  note: '', done_at: null, created_at: '2026-06-01T00:00:00Z', updated_at: '', ...p,
});

describe('a goal together', () => {
  it('counts milestones (a mission counts when it is passed) and lists the missions it led to', () => {
    const g = fut();
    const m1 = mkMission({ id: 'm1', status: 'completed', title: 'Operation Mortgage' });
    const m2 = mkMission({ id: 'm2', status: 'active', title: 'Open houses' });
    const w = mkWorld({
      futures: [g], missions: [m1, m2],
      tasks: [
        ms(g.id, { title: 'Pre-approval', done_at: '2026-07-01T00:00:00Z' }),
        ms(g.id, { title: 'Mortgage', mission_id: 'm1' }),
        ms(g.id, { title: 'Viewings', mission_id: 'm2' }),
        ms(g.id, { title: 'Pick a place' }),
        ms('other', { title: 'Not ours' }),
        ms(g.id, { title: 'A list item', list_id: 'l1', goal_id: null }),
      ],
    });
    const v = futureView(g, w, '2026-12-16');
    expect(v.milestones.map((x) => x.title)).toEqual(['Pre-approval', 'Mortgage', 'Viewings', 'Pick a place']);
    expect([v.done, v.total]).toEqual([2, 4]);
    expect(v.missions.map((m) => m.title)).toEqual(['Operation Mortgage', 'Open houses']);
    expect(v.money).toBeNull();
    expect(v.pct).toBe(50);
  });

  it('takes the money part from the linked savings goal, and averages the two', () => {
    const s = saving({ target: 10000 });
    const g = fut({ savings_goal_id: s.id, target_day: '2027-12-16' });
    const w = mkWorld({
      futures: [g], goals: [s],
      goalMoves: [{ id: 'mv', crew_id: 'c1', goal_id: s.id, user_id: B, day: '2026-12-01', amount: 2500, note: '', created_at: '' }],
      tasks: [ms(g.id, { done_at: '2026-07-01T00:00:00Z' }), ms(g.id)],
    });
    const v = futureView(g, w, '2026-12-16');
    expect(v.money?.saved).toBe(2500);
    expect(v.pct).toBe(Math.round((50 + 25) / 2));
    expect(v.daysLeft).toBe(365);
  });

  it('is 100% once marked done, and 0% with nothing to measure yet', () => {
    const w = mkWorld();
    expect(futureView(fut({ done_at: '2026-12-01T00:00:00Z' }), w, '2026-12-16').pct).toBe(100);
    expect(futureView(fut(), w, '2026-12-16').pct).toBe(0);
  });

  it('offers only shared savings goals that no other goal uses', () => {
    const used = saving({ title: 'Deposit' });
    const free = saving({ title: 'Honeymoon' });
    const mine = saving({ title: 'Camera', owner: A });
    const w = mkWorld({ goals: [used, free, mine], futures: [fut({ savings_goal_id: used.id })] });
    expect(unlinkedSavingsGoals(w).map((g) => g.title)).toEqual(['Honeymoon']);
  });
});
