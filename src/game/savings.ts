import type { SavingsSnapshot, World } from './types';
import { daysInMonth, prevMonth } from './money';

const cents = (n: number) => Math.round(n * 100) / 100;
const keyOf = (s: SavingsSnapshot) => s.owner ?? 'joint';
const newer = (a: SavingsSnapshot, b: SavingsSnapshot) =>
  a.day !== b.day ? a.day > b.day : a.created_at > b.created_at;

/** Latest snapshot per account (key: owner id, or 'joint'), optionally as of a day. */
export function latestByAccount(snaps: SavingsSnapshot[], asOfDay?: string): Map<string, SavingsSnapshot> {
  const out = new Map<string, SavingsSnapshot>();
  for (const s of snaps) {
    if (asOfDay && s.day > asOfDay) continue;
    const cur = out.get(keyOf(s));
    if (!cur || newer(s, cur)) out.set(keyOf(s), s);
  }
  return out;
}

export function savingsTotal(snaps: SavingsSnapshot[], asOfDay?: string): number {
  let t = 0;
  for (const s of latestByAccount(snaps, asOfDay).values()) t += s.balance;
  return cents(t);
}

export function savingsHistory(snaps: SavingsSnapshot[]): { day: string; total: number }[] {
  const days = [...new Set(snaps.map((s) => s.day))].sort();
  return days.map((day) => ({ day, total: savingsTotal(snaps, day) }));
}

export function savingsChange(snaps: SavingsSnapshot[]): { total: number; previous: number | null; change: number | null } {
  const h = savingsHistory(snaps);
  const total = h.length ? h[h.length - 1].total : 0;
  if (h.length < 2) return { total, previous: null, change: null };
  const previous = h[h.length - 2].total;
  return { total, previous, change: cents(total - previous) };
}

const lastDay = (month: string) => `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;

/**
 * Savings at the end of `month` and how much they grew over it. Null when no balance was
 * updated during the month (the recap then leaves the line out). `change` is null in the
 * first month of tracking, when there is no earlier balance to compare with.
 */
export function monthSavings(snaps: SavingsSnapshot[], month: string): { end: number; change: number | null } | null {
  if (!snaps.some((s) => s.day.startsWith(month + '-'))) return null;
  const end = savingsTotal(snaps, lastDay(month));
  const prevEnd = lastDay(prevMonth(month));
  const change = snaps.some((s) => s.day <= prevEnd) ? cents(end - savingsTotal(snaps, prevEnd)) : null;
  return { end, change };
}

export function accountLabel(owner: string | null, world: World): string {
  if (!owner) return 'Joint';
  return world.profiles.find((p) => p.id === owner)?.name ?? 'Player';
}
