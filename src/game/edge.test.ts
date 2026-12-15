import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { dayKey, daysTogether, streakFrom } from './stats';
import { dailyChallenges } from './daily';
import { monthKey, prevMonth } from './money';
import { sweepExpired } from './missionFlow';
import { mkMission } from './fixtures';

declare const process: { env: Record<string, string | undefined> };

// The couple lives in New York: run these on New York time, daylight-saving switches included.
const before = process.env.TZ;
beforeAll(() => { process.env.TZ = 'America/New_York'; });
afterAll(() => {
  if (before === undefined) delete process.env.TZ;
  else process.env.TZ = before;
});

const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime();

describe('calendar edges, New York time', () => {
  it('a day is the local calendar day, also in the last minutes before midnight', () => {
    expect(dayKey(at(2026, 12, 31, 23, 59))).toBe('2026-12-31');
    expect(dayKey(at(2027, 1, 1, 0, 1))).toBe('2027-01-01');
  });

  it('a streak runs across the end of a month and of a year', () => {
    expect(streakFrom(new Set(['2026-11-29', '2026-11-30', '2026-12-01']), at(2026, 12, 1))).toBe(3);
    expect(streakFrom(new Set(['2026-12-30', '2026-12-31', '2027-01-01']), at(2027, 1, 1, 0, 5))).toBe(3);
  });

  it('a streak survives the night the clocks change', () => {
    // US daylight saving starts 2026-03-08 and ends 2026-11-01
    expect(streakFrom(new Set(['2026-03-07', '2026-03-08', '2026-03-09']), at(2026, 3, 9, 0, 30))).toBe(3);
    expect(streakFrom(new Set(['2026-10-31', '2026-11-01', '2026-11-02']), at(2026, 11, 2, 23, 30))).toBe(3);
  });

  it('a streak is still alive until midnight and broken the day after a missed day', () => {
    const days = new Set(['2026-12-13', '2026-12-14']);
    expect(streakFrom(days, at(2026, 12, 15, 23, 59))).toBe(2); // not yet today: yesterday still counts
    expect(streakFrom(days, at(2026, 12, 16, 0, 1))).toBe(0); // the 15th was missed
  });

  it('days together counts calendar days, not 24-hour blocks, across a clock change', () => {
    expect(daysTogether('2026-03-01', at(2026, 3, 10, 0, 30))).toBe(9);
    expect(daysTogether('2026-10-25', at(2026, 11, 2, 23, 30))).toBe(8);
    expect(daysTogether('2026-12-15', at(2026, 12, 15, 0, 0))).toBe(0);
    expect(daysTogether('2027-01-01', at(2026, 12, 15))).toBe(0); // a start date in the future is not negative
  });

  it('months roll over at the year boundary', () => {
    expect(monthKey(new Date(at(2027, 1, 1, 0, 1)))).toBe('2027-01');
    expect(prevMonth('2027-01')).toBe('2026-12');
  });

  it("today's daily challenges stay the same all day and change the next day", () => {
    const morning = dailyChallenges('u1', dayKey(at(2026, 12, 15, 0, 1))).map((c) => c.key);
    const night = dailyChallenges('u1', dayKey(at(2026, 12, 15, 23, 59))).map((c) => c.key);
    expect(night).toEqual(morning);
    expect(new Set(morning).size).toBe(3);
  });
});

describe('deadlines', () => {
  it('only missions still waiting or in progress fail at the deadline; submitted proof is not punished', () => {
    const past = new Date(at(2026, 12, 14)).toISOString();
    const ms = [
      mkMission({ id: 'offered', status: 'offered', deadline: past }),
      mkMission({ id: 'active', status: 'active', deadline: past }),
      mkMission({ id: 'review', status: 'review', deadline: past }),
      mkMission({ id: 'done', status: 'completed', deadline: past }),
      mkMission({ id: 'open', status: 'active', deadline: null }),
      mkMission({ id: 'future', status: 'active', deadline: new Date(at(2026, 12, 16)).toISOString() }),
    ];
    expect(sweepExpired(ms, at(2026, 12, 15)).map((x) => x.id)).toEqual(['offered', 'active']);
  });
});
