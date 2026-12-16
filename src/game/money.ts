import type { MoneyCategoryRow, MoneyEntry, MoneyKind, World } from './types';
import { playerIds } from './stats';
import { recipientsOf } from './missionFlow';
import { tr } from '../i18n';
import { capFirst, fmtMoney, fmtMoneyCompact, fmtMonthYear, fmtNum } from '../i18n/format';

export interface MoneyCategory { id: string; label: string; icon: string }

/** A category whose label is read from the active language each time. */
function cat(kind: MoneyKind, id: string, icon: string): MoneyCategory {
  return { id, icon, get label() { return (tr().moneyCat[kind] as Record<string, string>)[id] ?? id; } };
}

export const MADE_CATEGORIES: MoneyCategory[] = [
  cat('made', 'salary', 'cash'),
  cat('made', 'side', 'zap'),
  cat('made', 'gift', 'gift'),
  cat('made', 'refund', 'refresh'),
  cat('made', 'other', 'sparkles'),
];

export const SPENT_CATEGORIES: MoneyCategory[] = [
  cat('spent', 'food', 'utensils'),
  cat('spent', 'groceries', 'bag'),
  cat('spent', 'rent', 'shield'),
  cat('spent', 'transport', 'car'),
  cat('spent', 'fun', 'ticket'),
  cat('spent', 'shopping', 'gem'),
  cat('spent', 'other', 'sparkles'),
];

/** The name of a category: built-in, or one of the couple's own (archived ones keep their name). */
export function categoryLabel(kind: MoneyKind, id: string, custom: MoneyCategoryRow[] = []): string {
  const list = kind === 'made' ? MADE_CATEGORIES : SPENT_CATEGORIES;
  return list.find((c) => c.id === id)?.label ?? custom.find((c) => c.id === id)?.label ?? tr().moneyCat[kind].other;
}

/**
 * What an amount field keeps of what was typed: digits and one decimal point. A comma is the decimal point where the
 * language writes 12,50 (uk, ru: their phone keyboards type a comma), and a thousands separator in English.
 */
export function amountInput(typed: string): string {
  const decimalComma = fmtNum(1.5).includes(',');
  const s = (decimalComma ? typed.replace(/,/g, '.') : typed).replace(/[^0-9.]/g, '');
  const i = s.indexOf('.');
  return i < 0 ? s : s.slice(0, i + 1) + s.slice(i + 1).replace(/\./g, '');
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

/** "December 2026" · "Декабрь 2026". */
export function monthLabel(month: string, style: 'long' | 'short' = 'long'): string {
  return capFirst(fmtMonthYear(`${month}-01`, style));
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

/** $1,250 / $12.50; 1 250,50 $ in uk and ru. Always US dollars. */
export const formatMoney = fmtMoney;
/** For tight spots: $249.3K / $1.24M. */
export const formatMoneyCompact = fmtMoneyCompact;
