import type { MoneyEntry, MoneyKind, World } from './types';
import { playerIds } from './stats';
import { recipientsOf } from './missionFlow';

export interface MoneyCategory { id: string; label: string; icon: string }

export const MADE_CATEGORIES: MoneyCategory[] = [
  { id: 'salary', label: 'Paycheck', icon: 'cash' },
  { id: 'side', label: 'Side hustle', icon: 'zap' },
  { id: 'gift', label: 'Gift', icon: 'gift' },
  { id: 'refund', label: 'Refund', icon: 'refresh' },
  { id: 'other', label: 'Other', icon: 'sparkles' },
];

export const SPENT_CATEGORIES: MoneyCategory[] = [
  { id: 'food', label: 'Food & drink', icon: 'utensils' },
  { id: 'groceries', label: 'Groceries', icon: 'bag' },
  { id: 'rent', label: 'Rent & bills', icon: 'shield' },
  { id: 'transport', label: 'Subway & rides', icon: 'car' },
  { id: 'fun', label: 'Going out', icon: 'ticket' },
  { id: 'shopping', label: 'Shopping', icon: 'gem' },
  { id: 'other', label: 'Other', icon: 'sparkles' },
];

export function categoryLabel(kind: MoneyKind, id: string): string {
  const list = kind === 'made' ? MADE_CATEGORIES : SPENT_CATEGORIES;
  return list.find((c) => c.id === id)?.label ?? 'Other';
}

/** 'YYYY-MM' for a 'YYYY-MM-DD' day or a Date. */
export function monthKey(d: string | Date): string {
  if (typeof d === 'string') return d.slice(0, 7);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

export function prevMonth(month: string): string {
  const [y, m] = month.split('-').map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`;
}

export function monthLabel(month: string, style: 'long' | 'short' = 'long'): string {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString('en-US', { month: style, year: 'numeric' });
}

export function daysInMonth(month: string): number {
  const [y, m] = month.split('-').map(Number);
  return new Date(y, m, 0).getDate();
}

/** Round to cents so floating point never shows $0.30000000004. */
const cents = (n: number) => Math.round(n * 100) / 100;

export interface Totals { made: number; spent: number; saved: number }

export function totalsOf(entries: MoneyEntry[]): Totals {
  let made = 0, spent = 0;
  for (const e of entries) {
    if (e.kind === 'made') made += Number(e.amount);
    else spent += Number(e.amount);
  }
  return { made: cents(made), spent: cents(spent), saved: cents(made - spent) };
}

export interface DayTotals extends Totals {
  day: string;
  byUser: Record<string, Totals>;
  entries: MoneyEntry[];
}

export function dayTotals(entries: MoneyEntry[], day: string, userIds: string[]): DayTotals {
  const list = entries.filter((e) => e.day === day);
  const byUser: Record<string, Totals> = {};
  for (const u of userIds) byUser[u] = totalsOf(list.filter((e) => e.user_id === u));
  return { day, ...totalsOf(list), byUser, entries: list };
}

export interface MonthSummary extends Totals {
  month: string;
  byUser: Record<string, Totals>;
  daysLogged: number;
  /** saved / made, 0..1 (0 when nothing was made) */
  savingsRate: number;
  topSpend: { category: string; amount: number } | null;
  bestDay: { day: string; saved: number } | null;
  /** one bar per calendar day: what was saved (negative = overspent) */
  daily: { day: string; saved: number; logged: boolean }[];
  previous: Totals;
  goal: number | null;
  goalMet: boolean | null;
  missionsPassed: number;
  gameCashEarned: number;
}

export function monthSummary(world: World, month: string): MonthSummary {
  const ids = playerIds(world);
  const inMonth = world.money.filter((e) => monthKey(e.day) === month);
  const totals = totalsOf(inMonth);
  const byUser: Record<string, Totals> = {};
  for (const u of ids) byUser[u] = totalsOf(inMonth.filter((e) => e.user_id === u));

  const spendByCat = new Map<string, number>();
  for (const e of inMonth) if (e.kind === 'spent') spendByCat.set(e.category, (spendByCat.get(e.category) ?? 0) + Number(e.amount));
  let topSpend: MonthSummary['topSpend'] = null;
  for (const [category, amount] of spendByCat) if (!topSpend || amount > topSpend.amount) topSpend = { category, amount: cents(amount) };

  const daily: MonthSummary['daily'] = [];
  const n = daysInMonth(month);
  for (let d = 1; d <= n; d++) {
    const day = `${month}-${String(d).padStart(2, '0')}`;
    const list = inMonth.filter((e) => e.day === day);
    daily.push({ day, saved: totalsOf(list).saved, logged: list.length > 0 });
  }
  const logged = daily.filter((d) => d.logged);
  const bestDay = logged.length ? logged.reduce((a, b) => (b.saved > a.saved ? b : a)) : null;

  const goal = world.crew.monthly_goal ?? null;
  const passed = world.missions.filter((m) => m.status === 'completed' && m.completed_at && monthKey(new Date(m.completed_at)) === month);
  const gameCashEarned = passed.reduce((s, m) => s + m.cash_reward * recipientsOf(m, ids).length, 0);

  return {
    month,
    ...totals,
    byUser,
    daysLogged: logged.length,
    savingsRate: totals.made > 0 ? Math.max(0, totals.saved) / totals.made : 0,
    topSpend,
    bestDay: bestDay ? { day: bestDay.day, saved: bestDay.saved } : null,
    daily,
    previous: totalsOf(world.money.filter((e) => monthKey(e.day) === prevMonth(month))),
    goal,
    goalMet: goal == null ? null : totals.saved >= goal,
    missionsPassed: passed.length,
    gameCashEarned,
  };
}

/** Months that have any money logged, newest first. */
export function loggedMonths(world: World): string[] {
  return [...new Set(world.money.map((e) => monthKey(e.day)))].sort().reverse();
}

export function formatMoney(n: number, opts: { sign?: boolean } = {}): string {
  const abs = Math.abs(n);
  const s = abs.toLocaleString('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: abs % 1 ? 2 : 0, maximumFractionDigits: 2 });
  if (n < 0) return '−' + s;
  return opts.sign && n > 0 ? '+' + s : s;
}

/** For tight spots: exact below $100,000, then $249.3K / $1.24M. Pair it with the exact value in a title. */
export function formatMoneyCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs < 100_000) return formatMoney(n);
  const s = abs >= 1_000_000 ? `$${(abs / 1_000_000).toFixed(2)}M` : `$${(abs / 1000).toFixed(1)}K`;
  return n < 0 ? '−' + s : s;
}
