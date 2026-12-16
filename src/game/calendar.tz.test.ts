// Time zones and daylight saving: the calendar must show the same days whatever zone the phone is in,
// including zones where the clocks jump at midnight (Chile) and on the days the clocks change.
import { afterAll, describe, expect, it } from 'vitest';
import { missionPreset, monthWeeks, nextUp, localDay } from './calendar';
import { mkWorld } from './fixtures';
import type { CalEvent } from './types';

// the app's tsconfig has no Node types; tests run in Node, where setting TZ switches the zone at once
const env = (globalThis as unknown as { process: { env: Record<string, string | undefined> } }).process.env;
const ZONES = ['America/New_York', 'America/Santiago', 'Europe/Kyiv', 'Pacific/Auckland', 'Pacific/Kiritimati', 'Pacific/Pago_Pago'];
const original = env.TZ;
afterAll(() => { env.TZ = original; });

const ev = (over: Partial<CalEvent>): CalEvent => ({
  id: 'e1', crew_id: 'c1', created_by: 'u1', title: 'Plan', day: '2027-03-14', at_time: null,
  yearly: false, place_id: null, note: '', created_at: '2027-01-01T00:00:00Z', ...over,
});

function next(day: string) {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return t.toISOString().slice(0, 10);
}

describe.each(ZONES)('in %s', (zone) => {
  it('every month around the clock changes has each day once, in order, Monday first', () => {
    env.TZ = zone;
    for (const month of ['2027-03', '2027-04', '2027-09', '2027-10', '2027-11', '2028-02']) {
      const days = monthWeeks(month).flat();
      expect(days.length % 7).toBe(0);
      for (let i = 1; i < days.length; i++) expect(days[i]).toBe(next(days[i - 1]));
      expect(new Date(`${days[0]}T12:00:00Z`).getUTCDay()).toBe(1);
      const inMonth = days.filter((d) => d.startsWith(month));
      expect(inMonth[0]).toBe(`${month}-01`);
      expect(new Set(inMonth).size).toBe(inMonth.length);
    }
  });

  it('Next up walks across a clock change without skipping or repeating a day', () => {
    env.TZ = zone;
    const w = { ...mkWorld(), events: [ev({ day: '2027-04-10', title: 'After the change' })] };
    w.crew = { ...w.crew, started_on: null };
    expect(nextUp(w, '2027-03-08', 40)?.day).toBe('2027-04-10');
    const w2 = { ...w, events: [ev({ day: '2027-09-12' })] };
    expect(nextUp(w2, '2027-09-01', 30)?.day).toBe('2027-09-12');
  });

  it('a plan turned into a mission keeps its day and time on the day the clocks change', () => {
    env.TZ = zone;
    for (const day of ['2027-03-14', '2027-04-04', '2027-09-05', '2027-11-07']) {
      const p = missionPreset(ev({ day, at_time: '08:30' }), []);
      expect(localDay(p.deadline!)).toBe(day);
      const t = new Date(p.deadline!);
      expect([t.getHours(), t.getMinutes()]).toEqual([8, 30]);
      const allDay = missionPreset(ev({ day, at_time: null }), []);
      expect(localDay(allDay.deadline!)).toBe(day);
    }
  });
});
