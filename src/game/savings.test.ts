import { describe, expect, it } from 'vitest';
import { A, B, mkWorld } from './fixtures';
import { accountChanges, accountLabel, latestByAccount, monthSavings, savingsChange, savingsHistory, savingsTotal } from './savings';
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
  it('reports the change since the previous update, per account', () => {
    expect(savingsChange(snaps)).toEqual({ total: 12600.5, change: 500, asOf: '2026-12-01', since: '2026-10-15', baselineOnly: false }); // only A changed on Dec 1, last updated Oct 15
  });
  it('treats an account\'s first balance as its starting point, not as growth', () => {
    // David's account is added on a later day: the total jumps, but nothing was "saved"
    const added = [snap(null, '2026-10-01', 8000), snap(B, '2026-10-20', 4150)];
    expect(savingsChange(added)).toEqual({ total: 12150, change: null, asOf: '2026-10-20', since: '2026-10-01', baselineOnly: true });
    expect(savingsChange([snap(null, '2026-10-01', 100)])).toEqual({ total: 100, change: null, asOf: '2026-10-01', since: null, baselineOnly: true });
    expect(savingsChange([])).toEqual({ total: 0, change: null, asOf: null, since: null, baselineOnly: false });
  });
  it('reports a drop as a negative change', () => {
    const fell = [snap(null, '2026-10-01', 9000), snap(null, '2026-11-01', 8500)];
    expect(savingsChange(fell).change).toBe(-500);
  });
  it('lists each update with its change against the same account', () => {
    expect(accountChanges(snaps).map((c) => c.delta)).toEqual([null, null, 1000, 100.5, 500]);
  });
  it('summarises a month: growth only from confirmed updates, baselines excluded', () => {
    expect(monthSavings(snaps, '2026-09')).toBeNull();
    expect(monthSavings(snaps, '2026-10')).toEqual({ end: 11000, growth: null, updatedThisMonth: true, lastUpdate: '2026-10-15' });
    expect(monthSavings(snaps, '2026-11')).toEqual({ end: 12100.5, growth: 1100.5, updatedThisMonth: true, lastUpdate: '2026-11-01' });
    expect(monthSavings(snaps, '2026-12')).toEqual({ end: 12600.5, growth: 500, updatedThisMonth: true, lastUpdate: '2026-12-01' });
  });
  it('still shows savings in a month without an update, with the date it is from and no made-up growth', () => {
    const quiet = [snap(null, '2026-08-03', 5000), snap(null, '2026-10-02', 5600)];
    expect(monthSavings(quiet, '2026-09')).toEqual({ end: 5000, growth: null, updatedThisMonth: false, lastUpdate: '2026-08-03' });
    expect(monthSavings(quiet, '2026-10')).toEqual({ end: 5600, growth: 600, updatedThisMonth: true, lastUpdate: '2026-10-02' });
  });
  it('labels accounts', () => {
    const w = mkWorld();
    expect(accountLabel(null, w)).toBe('Joint');
    expect(accountLabel(B, w)).toBe('Sam');
  });
});

describe('savings changes per account', () => {
  it("measures the change against each account's own previous update", () => {
    const s = [snap(null, '2026-10-01', 8000), snap(A, '2026-11-20', 3000), snap(null, '2026-12-01', 8500)];
    expect(savingsChange(s)).toMatchObject({ change: 500, since: '2026-10-01', baselineOnly: false });
  });
  it('a same-day correction of a starting balance is still the starting balance', () => {
    const s = [
      snap(null, '2026-10-01', 1000, '2026-10-01T10:00:00Z'),
      snap(null, '2026-10-01', 1200, '2026-10-01T11:00:00Z'),
    ];
    expect(savingsChange(s)).toMatchObject({ total: 1200, change: null, baselineOnly: true });
    expect(monthSavings(s, '2026-10')).toMatchObject({ end: 1200, growth: null, updatedThisMonth: true });
    const later = [...s, snap(null, '2026-11-01', 1300)];
    expect(accountChanges(later).map((c) => c.delta)).toEqual([null, null, 100]);
  });
});
