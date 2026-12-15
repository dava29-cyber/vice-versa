import { describe, expect, it } from 'vitest';
import { A, B, mkWorld } from './fixtures';
import { accountLabel, latestByAccount, monthSavings, savingsChange, savingsHistory, savingsTotal } from './savings';
import type { SavingsSnapshot } from './types';

let n = 0;
const snap = (owner: string | null, day: string, balance: number, created_at = day + 'T12:00:00Z'): SavingsSnapshot =>
  ({ id: 's' + ++n, crew_id: 'c1', user_id: A, owner, day, balance, note: '', created_at });

const snaps = [
  snap(null, '2026-10-01', 8000),
  snap(A, '2026-10-15', 3000),
  snap(null, '2026-11-01', 9000),
  snap(null, '2026-11-01', 9100.5, '2026-11-01T20:00:00Z'), // same day, later entry wins
  snap(A, '2026-12-01', 3500),
];

describe('savings', () => {
  it('uses the latest snapshot of each account', () => {
    const m = latestByAccount(snaps);
    expect(m.get('joint')?.balance).toBe(9100.5);
    expect(m.get(A)?.balance).toBe(3500);
    expect(savingsTotal(snaps)).toBe(12600.5);
  });
  it('totals as of a day, counting accounts with no snapshot yet as zero', () => {
    expect(savingsTotal(snaps, '2026-10-10')).toBe(8000);
    expect(savingsTotal(snaps, '2026-09-30')).toBe(0);
  });
  it('builds one history point per snapshot day', () => {
    expect(savingsHistory(snaps)).toEqual([
      { day: '2026-10-01', total: 8000 },
      { day: '2026-10-15', total: 11000 },
      { day: '2026-11-01', total: 12100.5 },
      { day: '2026-12-01', total: 12600.5 },
    ]);
  });
  it('reports the change since the previous update day', () => {
    expect(savingsChange(snaps)).toEqual({ total: 12600.5, previous: 12100.5, change: 500 });
    expect(savingsChange([snap(null, '2026-10-01', 100)])).toEqual({ total: 100, previous: null, change: null });
  });
  it('summarises a month, or nothing before the first snapshot', () => {
    expect(monthSavings(snaps, '2026-09')).toBeNull();
    expect(monthSavings(snaps, '2026-11')).toEqual({ end: 12100.5, change: 1100.5 });
  });
  it('does not count the balances entered in the first month as that month\'s gain', () => {
    expect(monthSavings(snaps, '2026-10')).toEqual({ end: 11000, change: null });
  });
  it('omits the recap savings line in a month with no balance updates', () => {
    const quiet = [snap(null, '2026-08-03', 5000), snap(null, '2026-10-02', 5600)];
    expect(monthSavings(quiet, '2026-09')).toBeNull();
    expect(monthSavings(quiet, '2026-10')).toEqual({ end: 5600, change: 600 });
  });
  it('labels accounts', () => {
    const w = mkWorld();
    expect(accountLabel(null, w)).toBe('Joint');
    expect(accountLabel(B, w)).toBe('Sam');
  });
});
