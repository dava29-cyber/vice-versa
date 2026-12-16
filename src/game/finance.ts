// Finance 2.0: due dates of bills and incomes, budgets, the month's cash flow, months compared, savings goals.
// Every number here is either real (logged entries, balances) or a projection, and the two never mix: a
// projection only ever comes from bills and incomes not settled yet, or from the pace of recorded activity.
import type { Budget, GoalMove, MoneyCategoryRow, MoneyEntry, MoneyKind, MoneyScope, Recurring, SavingsGoal, World } from './types';
import { MADE_CATEGORIES, SPENT_CATEGORIES, monthKey, prevMonth, totalsOf, type MoneyCategory, type Totals } from './money';
import { accountChanges, latestByAccount, savingsTotal } from './savings';

const cents = (n: number) => Math.round(n * 100) / 100;
const DAY = 86_400_000;
const MONTH_DAYS = 30.44;

const toUtc = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
const fromUtc = (t: number) => new Date(t).toISOString().slice(0, 10);
export const addDays = (d: string, n: number) => fromUtc(toUtc(d) + n * DAY);
export const daysBetween = (a: string, b: string) => Math.round((toUtc(b) - toUtc(a)) / DAY);

// ─── due dates ───

/** The n-th due date (0 = the first). Months and years count from the first due date, keeping its day or the month's last. */
export function dueAt(r: Pick<Recurring, 'first_due' | 'cadence'>, n: number): string {
  if (r.cadence === 'weekly') return addDays(r.first_due, 7 * n);
  const [y, m, d] = r.first_due.split('-').map(Number);
  const months = r.cadence === 'monthly' ? n : 12 * n;
  const ty = y + Math.floor((m - 1 + months) / 12);
  const tm = ((m - 1 + months) % 12) + 1;
  const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  return `${ty}-${String(tm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

/** Due dates not settled yet, oldest first, up to `until` (inclusive) and the end date. */
export function unsettled(r: Recurring, until: string): string[] {
  const out: string[] = [];
  for (let i = 0; i < 5000; i++) {
    const d = dueAt(r, i);
    if (r.end_day && d > r.end_day) break;
    if (d > until) break;
    if (!r.paid_through || d > r.paid_through) out.push(d);
  }
  return out;
}

/** The next due date to settle, or null after the last one. */
export function nextDue(r: Recurring): string | null {
  for (let i = 0; i < 5000; i++) {
    const d = dueAt(r, i);
    if (r.end_day && d > r.end_day) return null;
    if (!r.paid_through || d > r.paid_through) return d;
  }
  return null;
}

export interface DueItem {
  recurring: Recurring;
  due: string;
  /** before today and not settled */
  late: boolean;
  /** the bill's next due date: the only one that can be settled now */
  first: boolean;
}

/** Everything late, and everything due within `horizon` days, oldest first. */
export function openDues(recurring: Recurring[], today: string, horizon = 30): DueItem[] {
  const until = addDays(today, horizon);
  const out: DueItem[] = [];
  for (const r of recurring) {
    unsettled(r, until).forEach((due, i) => out.push({ recurring: r, due, late: due < today, first: i === 0 }));
  }
  return out.sort((a, b) => a.due.localeCompare(b.due));
}

// ─── whose money ───

/** all: everything; shared: the couple's money; a user id: that person's own money. */
export type MoneyView = 'all' | 'shared' | string;

export const scopeOf = (e: MoneyEntry): MoneyScope => e.scope ?? 'personal';

export function inView(e: MoneyEntry, view: MoneyView): boolean {
  if (view === 'all') return true;
  if (view === 'shared') return scopeOf(e) === 'shared';
  return scopeOf(e) === 'personal' && e.user_id === view;
}

/** A bill, an income or a budget belongs to the shared money (owner null) or to one person. */
export function ownedInView(owner: string | null, view: MoneyView): boolean {
  if (view === 'all') return true;
  if (view === 'shared') return owner == null;
  return owner === view;
}

// ─── categories ───

/** Built-in categories, then the couple's own (archived ones only on request). */
export function categoriesFor(kind: MoneyKind, custom: MoneyCategoryRow[], withArchived = false): MoneyCategory[] {
  const builtIn = kind === 'made' ? MADE_CATEGORIES : SPENT_CATEGORIES;
  const own = custom
    .filter((c) => c.kind === kind && (withArchived || !c.archived))
    .map((c) => ({ id: c.id, label: c.label, icon: c.icon }));
  return [...builtIn, ...own];
}

// ─── budgets ───

export interface BudgetStatus {
  budget: Budget;
  /** real spending this month that the budget covers */
  spent: number;
  /** bills not settled yet this month that it covers (an estimate) */
  planned: number;
  left: number;
  /** spent / amount, 0.. (over 1 when over) */
  pct: number;
  over: boolean;
  /** spent + planned goes over */
  projectedOver: boolean;
}

const budgetCovers = (b: Budget, e: MoneyEntry) =>
  e.kind === 'spent' && (b.category == null || e.category === b.category)
  && (b.owner == null ? scopeOf(e) === 'shared' : scopeOf(e) === 'personal' && e.user_id === b.owner);

const monthEnd = (month: string) => {
  const [y, m] = month.split('-').map(Number);
  return `${month}-${String(new Date(Date.UTC(y, m, 0)).getUTCDate()).padStart(2, '0')}`;
};

/** Unsettled due dates in `month`, but only for the current month or later: a past month has no projection. */
function duesInMonth(recurring: Recurring[], month: string, today: string): { r: Recurring; due: string }[] {
  if (month < monthKey(today)) return [];
  const out: { r: Recurring; due: string }[] = [];
  for (const r of recurring) for (const due of unsettled(r, monthEnd(month))) if (monthKey(due) === month) out.push({ r, due });
  return out;
}

export function budgetStatus(world: World, month: string, today: string): BudgetStatus[] {
  const entries = world.money.filter((e) => monthKey(e.day) === month);
  const dues = duesInMonth(world.recurring.filter((r) => r.kind === 'spent'), month, today);
  return world.budgets.map((b) => {
    const spent = cents(entries.filter((e) => budgetCovers(b, e)).reduce((t, e) => t + Number(e.amount), 0));
    const planned = cents(dues.filter(({ r }) => r.owner === b.owner && (b.category == null || r.category === b.category))
      .reduce((t, { r }) => t + Number(r.amount), 0));
    const amount = Number(b.amount);
    return {
      budget: b, spent, planned, left: cents(amount - spent), pct: amount > 0 ? spent / amount : 0,
      over: spent > amount, projectedOver: spent + planned > amount,
    };
  });
}

// ─── the month's money ───

export interface CashFlow {
  /** what really happened this month */
  actual: Totals;
  /** incomes and bills still due this month (estimates) */
  expectedIn: number;
  expectedOut: number;
  /** actual saved + expected in − expected out */
  projectedNet: number;
}

export function cashFlow(world: World, month: string, view: MoneyView, today: string): CashFlow {
  const actual = totalsOf(world.money.filter((e) => monthKey(e.day) === month && inView(e, view)));
  const dues = duesInMonth(world.recurring.filter((r) => ownedInView(r.owner, view)), month, today);
  const sum = (kind: MoneyKind) => cents(dues.filter(({ r }) => r.kind === kind).reduce((t, { r }) => t + Number(r.amount), 0));
  const expectedIn = sum('made'), expectedOut = sum('spent');
  return { actual, expectedIn, expectedOut, projectedNet: cents(actual.saved + expectedIn - expectedOut) };
}

/** The last `n` months up to `month`, oldest first, empty months included. */
export function monthSeries(world: World, month: string, view: MoneyView, n = 6): { month: string; made: number; spent: number }[] {
  const months: string[] = [month];
  while (months.length < n) months.unshift(prevMonth(months[0]));
  return months.map((m) => {
    const t = totalsOf(world.money.filter((e) => monthKey(e.day) === m && inView(e, view)));
    return { month: m, made: t.made, spent: t.spent };
  });
}

/** Spending by category this month against last month, biggest now first. */
export function categoryChange(world: World, month: string, view: MoneyView): { category: string; now: number; before: number; change: number }[] {
  const sums = (m: string) => {
    const out = new Map<string, number>();
    for (const e of world.money) if (e.kind === 'spent' && monthKey(e.day) === m && inView(e, view)) out.set(e.category, (out.get(e.category) ?? 0) + Number(e.amount));
    return out;
  };
  const now = sums(month), before = sums(prevMonth(month));
  return [...new Set([...now.keys(), ...before.keys()])]
    .map((category) => {
      const a = cents(now.get(category) ?? 0), b = cents(before.get(category) ?? 0);
      return { category, now: a, before: b, change: cents(a - b) };
    })
    .sort((x, y) => y.now - x.now || y.before - x.before);
}

// ─── savings goals ───

const PACE_WINDOW = 90;
const MIN_HISTORY = 14;

const movesOf = (world: World, g: SavingsGoal): GoalMove[] => world.goalMoves.filter((m) => m.goal_id === g.id);
const accountKey = (g: SavingsGoal) => g.owner ?? 'joint';

/** What the goal holds now. */
export function goalSaved(g: SavingsGoal, world: World): number {
  if (g.tracks === 'set_aside') return cents(movesOf(world, g).reduce((t, m) => t + Number(m.amount), 0));
  if (g.tracks === 'total') return savingsTotal(world.savings);
  return cents(latestByAccount(world.savings).get(accountKey(g))?.balance ?? 0);
}

/**
 * Money per month going into the goal, from the last 90 days of what was recorded: the moves put aside,
 * or the confirmed balance changes (a new account's first balance is a starting point, not saving).
 * Null with less than two weeks of history or nothing recorded in the window.
 */
export function goalPace(g: SavingsGoal, world: World, today: string): number | null {
  const windowStart = addDays(today, -PACE_WINDOW);
  let sum = 0, any = false, firstDay: string | null = null;
  if (g.tracks === 'set_aside') {
    const moves = movesOf(world, g);
    firstDay = moves.map((m) => m.day).sort()[0] ?? null;
    for (const m of moves) if (m.day > windowStart && m.day <= today) { sum += Number(m.amount); any = true; }
  } else {
    const relevant = world.savings.filter((x) => g.tracks === 'total' || (x.owner ?? 'joint') === accountKey(g));
    firstDay = relevant.map((x) => x.day).sort()[0] ?? null;
    for (const c of accountChanges(relevant)) {
      if (c.delta == null || c.snap.day <= windowStart || c.snap.day > today) continue;
      sum += c.delta; any = true;
    }
  }
  if (!any || !firstDay) return null;
  const covered = daysBetween(firstDay > windowStart ? firstDay : windowStart, today);
  if (covered < MIN_HISTORY) return null;
  return cents((sum / Math.max(covered, 30)) * MONTH_DAYS);
}

export interface GoalView {
  goal: SavingsGoal;
  saved: number;
  remaining: number;
  /** saved / target, capped at 1 */
  pct: number;
  reached: boolean;
  /** estimate from the recorded pace; null without enough history */
  perMonth: number | null;
  eta: string | null;
  /** to reach the target date; null without a date, once reached, or after the date */
  needPerMonth: number | null;
  onTrack: boolean | null;
  /** the target date has passed and the goal is not reached */
  late: boolean;
}

export function goalView(g: SavingsGoal, world: World, today: string): GoalView {
  const saved = goalSaved(g, world);
  const target = Number(g.target);
  const remaining = cents(Math.max(0, target - saved));
  const reached = saved >= target;
  const perMonth = goalPace(g, world, today);
  const eta = !reached && perMonth != null && perMonth > 0 ? addDays(today, Math.ceil((remaining / perMonth) * MONTH_DAYS)) : null;
  const late = !reached && !!g.target_day && g.target_day < today;
  const daysLeft = g.target_day ? daysBetween(today, g.target_day) : 0;
  const needPerMonth = !reached && g.target_day && daysLeft > 0 ? cents(remaining / (daysLeft / MONTH_DAYS)) : null;
  return {
    goal: g, saved, remaining, pct: target > 0 ? Math.min(1, Math.max(0, saved / target)) : 0, reached, perMonth, eta,
    needPerMonth, onTrack: needPerMonth == null || perMonth == null ? null : perMonth >= needPerMonth, late,
  };
}

/** Money put aside across the goals that keep their own log. */
export function setAsideTotal(world: World): number {
  const ids = new Set(world.goals.filter((g) => g.tracks === 'set_aside').map((g) => g.id));
  return cents(world.goalMoves.filter((m) => ids.has(m.goal_id)).reduce((t, m) => t + Number(m.amount), 0));
}
