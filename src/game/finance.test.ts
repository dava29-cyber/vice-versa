import { describe, expect, it } from 'vitest';
import { A, B, mkMoney, mkWorld } from './fixtures';
import {
  budgetStatus, cashFlow, categoriesFor, categoryChange, dueAt, goalView, inView, monthSeries, nextDue, openDues, setAsideTotal,
} from './finance';
import { categoryLabel } from './money';
import type { Budget, GoalMove, MoneyCategoryRow, Recurring, SavingsGoal, SavingsSnapshot } from './types';

let n = 0;
const bill = (p: Partial<Recurring> = {}): Recurring => ({
  id: 'r' + ++n, crew_id: 'c1', user_id: A, owner: null, kind: 'spent', name: 'Rent', amount: 2400, category: 'rent',
  cadence: 'monthly', first_due: '2027-01-31', end_day: null, paid_through: null, remind: true, created_at: '', updated_at: '', ...p,
});
const budget = (p: Partial<Budget> = {}): Budget => ({
  id: 'b' + ++n, crew_id: 'c1', user_id: A, owner: null, category: null, amount: 1000, created_at: '', updated_at: '', ...p,
});
const goal = (p: Partial<SavingsGoal> = {}): SavingsGoal => ({
  id: 'g' + ++n, crew_id: 'c1', user_id: A, owner: null, title: 'Japan', target: 6000, target_day: null, tracks: 'set_aside',
  note: '', done_at: null, created_at: '2026-06-01T00:00:00Z', updated_at: '', ...p,
});
const move = (goal_id: string, day: string, amount: number, user_id = A): GoalMove =>
  ({ id: 'mv' + ++n, crew_id: 'c1', goal_id, user_id, day, amount, note: '', created_at: day + 'T12:00:00Z' });
const snap = (owner: string | null, day: string, balance: number): SavingsSnapshot =>
  ({ id: 's' + ++n, crew_id: 'c1', user_id: A, owner, day, balance, note: '', created_at: day + 'T12:00:00Z' });

describe('due dates', () => {
  it('counts months from the first due date, so the 31st comes back after February', () => {
    const r = bill();
    expect([0, 1, 2, 3].map((i) => dueAt(r, i))).toEqual(['2027-01-31', '2027-02-28', '2027-03-31', '2027-04-30']);
  });
  it('steps weeks and years, Feb 29 falling back to Feb 28', () => {
    expect(dueAt(bill({ cadence: 'weekly', first_due: '2027-01-05' }), 2)).toBe('2027-01-19');
    expect(dueAt(bill({ cadence: 'yearly', first_due: '2028-02-29' }), 1)).toBe('2029-02-28');
    expect(dueAt(bill({ cadence: 'yearly', first_due: '2028-02-29' }), 4)).toBe('2032-02-29');
  });
  it('the next due date is the first one after what was settled, and none after the end', () => {
    expect(nextDue(bill())).toBe('2027-01-31');
    expect(nextDue(bill({ paid_through: '2027-02-28' }))).toBe('2027-03-31');
    expect(nextDue(bill({ paid_through: '2027-02-28', end_day: '2027-03-15' }))).toBeNull();
  });
  it('lists what is late and what is coming within the horizon, oldest first; only the first of each bill can be settled', () => {
    const rent = bill();
    const gym = bill({ name: 'Gym', cadence: 'weekly', first_due: '2027-02-01', amount: 15 });
    const pay = bill({ kind: 'made', name: 'Salary', first_due: '2027-02-15', amount: 4000 });
    const dues = openDues([rent, gym, pay], '2027-02-10', 18);
    expect(dues.map((d) => [d.recurring.name, d.due, d.late && 'late', d.first && 'first'].filter(Boolean).join(' '))).toEqual([
      'Rent 2027-01-31 late first', 'Gym 2027-02-01 late first', 'Gym 2027-02-08 late', 'Gym 2027-02-15', 'Salary 2027-02-15 first',
      'Gym 2027-02-22', 'Rent 2027-02-28',
    ]);
  });
});

describe('views', () => {
  it('shared, mine, the partner\'s, or all together; old entries without a scope are personal', () => {
    const shared = mkMoney({ scope: 'shared', user_id: B });
    const mine = mkMoney({ user_id: A });
    const theirs = mkMoney({ scope: 'personal', user_id: B });
    const all = [shared, mine, theirs];
    expect(all.filter((e) => inView(e, 'all'))).toHaveLength(3);
    expect(all.filter((e) => inView(e, 'shared'))).toEqual([shared]);
    expect(all.filter((e) => inView(e, A))).toEqual([mine]);
    expect(all.filter((e) => inView(e, B))).toEqual([theirs]);
  });
});

describe('budgets', () => {
  const world = mkWorld({
    money: [
      mkMoney({ day: '2027-02-03', category: 'groceries', amount: 120, scope: 'shared', user_id: B }),
      mkMoney({ day: '2027-02-05', category: 'groceries', amount: 80, scope: 'shared' }),
      mkMoney({ day: '2027-02-05', category: 'groceries', amount: 999 }), // A's own groceries: not the shared budget
      mkMoney({ day: '2027-01-20', category: 'groceries', amount: 500, scope: 'shared' }), // last month
      mkMoney({ day: '2027-02-06', category: 'fun', amount: 60 }),
      mkMoney({ day: '2027-02-06', kind: 'made', category: 'salary', amount: 3000 }),
    ],
    budgets: [budget({ category: 'groceries', amount: 250 }), budget({ owner: A, amount: 1000 }), budget({ category: 'rent', amount: 2000 })],
    recurring: [bill({ first_due: '2027-02-28' }), bill({ name: 'Netflix', owner: A, category: 'fun', amount: 20, first_due: '2027-02-12' })],
  });
  const st = budgetStatus(world, '2027-02', '2027-02-10');
  it('counts the real spending of the month that the budget covers', () => {
    expect(st.map((s) => [s.budget.category ?? '*', s.budget.owner ?? 'shared', s.spent])).toEqual([
      ['groceries', 'shared', 200], ['*', A, 1059], ['rent', 'shared', 0],
    ]);
    expect(st[0].left).toBe(50);
    expect(st[1].over).toBe(true);
  });
  it('adds bills still to pay this month as a projection, kept apart from what was spent', () => {
    expect(st[2].planned).toBe(2400);
    expect(st[2].over).toBe(false);
    expect(st[2].projectedOver).toBe(true);
    expect(st[1].planned).toBe(20);
  });
});

describe('cash flow', () => {
  const world = mkWorld({
    money: [
      mkMoney({ day: '2027-02-01', kind: 'made', category: 'salary', amount: 3000 }),
      mkMoney({ day: '2027-02-02', amount: 500, scope: 'shared' }),
    ],
    recurring: [
      bill({ first_due: '2027-02-28' }),
      bill({ kind: 'made', name: 'Salary', owner: B, first_due: '2027-02-15', amount: 2500 }),
      bill({ name: 'Old', first_due: '2027-01-01', paid_through: '2027-02-01' }), // next is March: not this month
    ],
  });
  it('keeps the real month and the projection for the rest of it apart', () => {
    const cf = cashFlow(world, '2027-02', 'all', '2027-02-10');
    expect(cf.actual).toEqual({ made: 3000, spent: 500, saved: 2500 });
    expect(cf.expectedIn).toBe(2500);
    expect(cf.expectedOut).toBe(2400);
    expect(cf.projectedNet).toBe(2600);
  });
  it('a past month has no projection', () => {
    const cf = cashFlow(world, '2027-01', 'all', '2027-02-10');
    expect(cf.expectedIn).toBe(0);
    expect(cf.expectedOut).toBe(0);
  });
  it('follows the view', () => {
    const cf = cashFlow(world, '2027-02', 'shared', '2027-02-10');
    expect(cf.actual.spent).toBe(500);
    expect(cf.actual.made).toBe(0);
    expect(cf.expectedIn).toBe(0);
    expect(cf.expectedOut).toBe(2400);
  });
});

describe('months compared', () => {
  const world = mkWorld({
    money: [
      mkMoney({ day: '2026-12-03', amount: 100, category: 'food' }),
      mkMoney({ day: '2027-01-03', amount: 300, category: 'food' }),
      mkMoney({ day: '2027-01-04', amount: 50, category: 'fun' }),
      mkMoney({ day: '2027-02-03', amount: 200, category: 'food' }),
      mkMoney({ day: '2027-02-04', amount: 70, category: 'transport' }),
      mkMoney({ day: '2027-02-04', kind: 'made', amount: 900, category: 'salary' }),
    ],
  });
  it('gives the last months, oldest first, empty ones included', () => {
    expect(monthSeries(world, '2027-02', 'all', 4)).toEqual([
      { month: '2026-11', made: 0, spent: 0 }, { month: '2026-12', made: 0, spent: 100 },
      { month: '2027-01', made: 0, spent: 350 }, { month: '2027-02', made: 900, spent: 270 },
    ]);
  });
  it('compares spending by category with last month', () => {
    expect(categoryChange(world, '2027-02', 'all')).toEqual([
      { category: 'food', now: 200, before: 300, change: -100 },
      { category: 'transport', now: 70, before: 0, change: 70 },
      { category: 'fun', now: 0, before: 50, change: -50 },
    ]);
  });
});

describe('own categories', () => {
  const cats: MoneyCategoryRow[] = [
    { id: 'cc1', crew_id: 'c1', user_id: A, kind: 'spent', label: 'Cat food', icon: 'heart', archived: false, created_at: '' },
    { id: 'cc2', crew_id: 'c1', user_id: A, kind: 'spent', label: 'Old hobby', icon: 'ticket', archived: true, created_at: '' },
  ];
  it('come after the built-in ones; archived ones are not offered but keep their name', () => {
    const ids = categoriesFor('spent', cats).map((c) => c.id);
    expect(ids.slice(-2)).toEqual(['other', 'cc1']);
    expect(ids).not.toContain('cc2');
    expect(categoryLabel('spent', 'cc2', cats)).toBe('Old hobby');
    expect(categoryLabel('spent', 'cc1', cats)).toBe('Cat food');
    expect(categoryLabel('spent', 'nope', cats)).toBe('Other');
  });
});

describe('savings goals', () => {
  const today = '2027-02-10';
  it('a goal you put money aside for: saved, pace from the last 90 days, and an estimated date', () => {
    const g = goal({ target: 6000, target_day: '2027-12-01' });
    const moves = [move(g.id, '2026-10-01', 1000), move(g.id, '2026-11-20', 600), move(g.id, '2026-12-20', 600, B), move(g.id, '2027-01-20', 600)];
    const v = goalView(g, mkWorld({ goals: [g], goalMoves: moves }), today);
    expect(v.saved).toBe(2800);
    expect(v.remaining).toBe(3200);
    expect(v.perMonth).toBeCloseTo(608.7, 0); // 1800 over the 90-day window
    expect(v.eta).toBe('2027-07-20'); // 3200 left at 1800 per 90 days: 160 days
    expect(v.needPerMonth).toBeCloseTo(331.3, 0); // 294 days to Dec 1
    expect(v.onTrack).toBe(true);
  });
  it('says nothing about the pace from too little activity', () => {
    const g = goal({ created_at: '2027-02-05T00:00:00Z' });
    const v = goalView(g, mkWorld({ goals: [g], goalMoves: [move(g.id, '2027-02-05', 500)] }), today);
    expect(v.saved).toBe(500);
    expect(v.perMonth).toBeNull();
    expect(v.eta).toBeNull();
    expect(v.onTrack).toBeNull();
  });
  it('follows all savings or one account, never counting a new account\'s first balance as saved', () => {
    const savings = [snap(null, '2026-10-01', 8000), snap(null, '2026-12-01', 8600), snap(A, '2027-01-15', 5000), snap(null, '2027-02-01', 9200)];
    const all = goalView(goal({ tracks: 'total', target: 20000 }), mkWorld({ savings }), today);
    expect(all.saved).toBe(14200);
    expect(all.perMonth).toBeCloseTo(405.8, 0); // +600 (Dec) +600 (Feb) in 90 days; Alex's first balance is a starting point
    const joint = goalView(goal({ tracks: 'account', target: 10000 }), mkWorld({ savings }), today);
    expect(joint.saved).toBe(9200);
    const mine = goalView(goal({ tracks: 'account', owner: A, target: 6000 }), mkWorld({ savings }), today);
    expect(mine.saved).toBe(5000);
    expect(mine.perMonth).toBeNull();
  });
  it('a reached goal, and a target date that has passed', () => {
    const g = goal({ target: 500, target_day: '2027-01-01' });
    const v = goalView(g, mkWorld({ goalMoves: [move(g.id, '2026-12-01', 600)] }), today);
    expect(v.reached).toBe(true);
    expect(v.pct).toBe(1);
    const h = goal({ target: 5000, target_day: '2027-01-01' });
    const w = goalView(h, mkWorld({ goalMoves: [move(h.id, '2026-12-01', 600)] }), today);
    expect(w.late).toBe(true);
    expect(w.needPerMonth).toBeNull();
  });
  it('what is set aside across goals, against the savings', () => {
    const g1 = goal(), g2 = goal({ tracks: 'total' });
    const world = mkWorld({ goals: [g1, g2], goalMoves: [move(g1.id, '2026-12-01', 700), move(g1.id, '2026-12-02', -200), move(g2.id, '2026-12-01', 50)] });
    expect(setAsideTotal(world)).toBe(500);
  });
});
