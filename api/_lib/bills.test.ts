import { describe, expect, it } from 'vitest';
import { billLines, nextDueOf, type BillRow } from './bills';
import { dueKinds } from './schedule';

const row = (p: Partial<BillRow>): BillRow => ({
  id: 'r', crew_id: 'c1', owner: null, kind: 'spent', name: 'Rent', amount: 2400, cadence: 'monthly',
  first_due: '2027-01-31', end_day: null, paid_through: null, remind: true, ...p,
});

describe('bill due dates on the server (same rules as the app)', () => {
  it('keeps the 31st, steps weeks and years, and stops at the end', () => {
    expect(nextDueOf(row({ paid_through: '2027-01-31' }))).toBe('2027-02-28');
    expect(nextDueOf(row({ paid_through: '2027-02-28' }))).toBe('2027-03-31');
    expect(nextDueOf(row({ cadence: 'weekly', first_due: '2027-01-05', paid_through: '2027-01-12' }))).toBe('2027-01-19');
    expect(nextDueOf(row({ cadence: 'yearly', first_due: '2028-02-29', paid_through: '2028-02-29' }))).toBe('2029-02-28');
    expect(nextDueOf(row({ paid_through: '2027-01-31', end_day: '2027-02-15' }))).toBeNull();
  });
});

describe('who is reminded of what', () => {
  const rows = [
    row({ id: 'rent', first_due: '2027-02-01' }), // shared, today
    row({ id: 'gym', owner: 'A', name: 'Gym', amount: 45, first_due: '2027-02-02' }), // A's, tomorrow
    row({ id: 'phone', owner: 'B', name: 'Phone', amount: 30, first_due: '2027-02-01' }), // B's own
    row({ id: 'quiet', name: 'Quiet', remind: false, first_due: '2027-02-01' }),
    row({ id: 'pay', kind: 'made', name: 'Paycheck', first_due: '2027-02-01' }),
    row({ id: 'later', name: 'Later', first_due: '2027-02-05' }),
    row({ id: 'other', crew_id: 'c2', name: 'Not ours', first_due: '2027-02-01' }),
    row({ id: 'done', name: 'Paid early', first_due: '2027-02-01', paid_through: '2027-02-01' }),
  ];
  it('shared bills and your own, due today or tomorrow, with reminders on', () => {
    expect(billLines(rows, { id: 'A', crew_id: 'c1' }, '2027-02-01', 'en')).toEqual(['Rent · ≈ $2,400 · today', 'Gym · ≈ $45 · tomorrow']);
    expect(billLines(rows, { id: 'B', crew_id: 'c1' }, '2027-02-01', 'en')).toEqual(['Rent · ≈ $2,400 · today', 'Phone · ≈ $30 · today']);
  });
  it('in the person’s language', () => {
    expect(billLines(rows, { id: 'A', crew_id: 'c1' }, '2027-02-01', 'ru')[1]).toMatch(/^Gym · ≈ 45\s\$ · завтра$/);
    expect(billLines(rows, { id: 'A', crew_id: 'c1' }, '2027-02-01', 'uk')[0]).toMatch(/^Rent · ≈ 2\s400\s\$ · сьогодні$/);
  });
  it('comes at 9 in the morning, local time', () => {
    expect(dueKinds(new Date('2027-02-01T14:20:00Z'), 'America/New_York').bills).toBe('2027-02-01');
    expect(dueKinds(new Date('2027-02-01T15:20:00Z'), 'America/New_York').bills).toBeNull();
  });
});
