import { describe, expect, it } from 'vitest';
import { nyDay, safeTag } from './push';

// The daily cron runs at 01:30 UTC: that is still the previous evening in New York, winter and summer.
describe('nyDay at cron time', () => {
  it('is the New York evening date in winter (EST) and summer (EDT), whatever the server zone', () => {
    for (const tz of ['UTC', 'Asia/Tokyo', 'America/Los_Angeles']) {
      process.env.TZ = tz;
      expect(nyDay(new Date('2027-01-15T01:30:00Z'))).toBe('2027-01-14');
      expect(nyDay(new Date('2027-07-15T01:30:00Z'))).toBe('2027-07-14');
      expect(nyDay(new Date('2027-03-14T01:30:00Z'))).toBe('2027-03-13');
      expect(nyDay(new Date('2027-11-07T01:30:00Z'))).toBe('2027-11-06');
    }
  });
});

describe('safeTag', () => {
  it('keeps short plain tags and drops anything else', () => {
    expect(safeTag('cal-3f2a9c1e-0b7d-4a51-9a7e-1c2d3e4f5a6b')).toBe('cal-3f2a9c1e-0b7d-4a51-9a7e-1c2d3e4f5a6b');
    expect(safeTag('')).toBeUndefined();
    expect(safeTag('x'.repeat(65))).toBeUndefined();
    expect(safeTag('<script>')).toBeUndefined();
    expect(safeTag(42)).toBeUndefined();
    expect(safeTag(undefined)).toBeUndefined();
  });
});
