import type { SavingsSnapshot, World } from './types';
import { daysInMonth } from './money';
import { tr } from '../i18n';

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

const ordered = (snaps: SavingsSnapshot[]) =>
  [...snaps].sort((a, b) => (a.day !== b.day ? a.day.localeCompare(b.day) : a.created_at.localeCompare(b.created_at)));

/**
 * Every update with its change against the same account's previous balance.
 * An account's first balance is its starting point: `delta` is null, it is never counted as saved.
 */
export function accountChanges(snaps: SavingsSnapshot[]): { snap: SavingsSnapshot; delta: number | null }[] {
  const last = new Map<string, number>();
  const firstDay = new Map<string, string>();
  return ordered(snaps).map((x) => {
    const k = keyOf(x);
    if (!firstDay.has(k)) firstDay.set(k, x.day);
    const prev = last.get(k);
    last.set(k, x.balance);
    // every entry on an account's first day (a typo fixed that day included) sets the starting point
    const baseline = prev === undefined || firstDay.get(k) === x.day;
    return { snap: x, delta: baseline ? null : cents(x.balance - (prev as number)) };
  });
}

/**
 * The total now, and what the latest update changed. `change` is null when the latest update only
 * set starting balances (`baselineOnly`), so a newly added account never looks like money saved.
 */
export function savingsChange(snaps: SavingsSnapshot[]): {
  total: number; change: number | null; asOf: string | null; since: string | null; baselineOnly: boolean;
} {
  const total = savingsTotal(snaps);
  if (!snaps.length) return { total, change: null, asOf: null, since: null, baselineOnly: false };
  const changes = accountChanges(snaps);
  const asOf = changes[changes.length - 1].snap.day;
  const latest = changes.filter((c) => c.snap.day === asOf);
  // "since": the oldest previous update among the accounts that changed, so the line never claims a shorter span
  const updated = new Set(latest.map((c) => keyOf(c.snap)));
  const before = changes.filter((c) => c.snap.day < asOf);
  const prevOfUpdated = before.filter((c) => updated.has(keyOf(c.snap)));
  const lastDayOf = (k: string) => prevOfUpdated.filter((c) => keyOf(c.snap) === k).map((c) => c.snap.day).sort().at(-1);
  const prevDays = [...updated].map(lastDayOf).filter((d): d is string => !!d).sort();
  const since = prevDays[0] ?? before.map((c) => c.snap.day).sort().at(-1) ?? null;
  // several updates of one account that day: its change is last balance minus the balance before that day
  const byAccount = new Map<string, number | null>();
  for (const c of latest) {
    const k = keyOf(c.snap);
    if (!byAccount.has(k)) byAccount.set(k, c.delta);
    else if (c.delta !== null) byAccount.set(k, cents((byAccount.get(k) ?? 0) + c.delta));
  }
  const confirmed = [...byAccount.values()].filter((d): d is number => d !== null);
  if (!confirmed.length) return { total, change: null, asOf, since, baselineOnly: true };
  return { total, change: cents(confirmed.reduce((t, d) => t + d, 0)), asOf, since, baselineOnly: false };
}

const lastDay = (month: string) => `${month}-${String(daysInMonth(month)).padStart(2, '0')}`;

/**
 * Savings at the end of `month`. Null before the first balance ever. `growth` adds up only the confirmed
 * changes made during the month (starting balances excluded) and is null when there were none;
 * `lastUpdate` says how fresh `end` is, for months nobody updated.
 */
export function monthSavings(snaps: SavingsSnapshot[], month: string): {
  end: number; growth: number | null; updatedThisMonth: boolean; lastUpdate: string;
} | null {
  const endDay = lastDay(month);
  const upTo = snaps.filter((x) => x.day <= endDay);
  if (!upTo.length) return null;
  const inMonth = accountChanges(upTo).filter((c) => c.snap.day.startsWith(month + '-'));
  const deltas = inMonth.map((c) => c.delta).filter((d): d is number => d !== null);
  return {
    end: savingsTotal(snaps, endDay),
    growth: deltas.length ? cents(deltas.reduce((t, d) => t + d, 0)) : null,
    updatedThisMonth: inMonth.length > 0,
    lastUpdate: upTo.map((x) => x.day).sort().at(-1) as string,
  };
}

export function accountLabel(owner: string | null, world: World): string {
  if (!owner) return tr().bank.joint;
  return world.profiles.find((p) => p.id === owner)?.name ?? tr().bank.player;
}
