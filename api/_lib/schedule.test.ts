import { describe, expect, it } from 'vitest';
import { dueKinds, zoneOr } from './schedule';

describe('who gets a reminder this hour', () => {
  it('New York evening falls at 01:xx UTC in winter and 00:xx UTC in summer', () => {
    expect(dueKinds(new Date('2026-01-15T01:30:00Z'), 'America/New_York')).toEqual({ daily: '2026-01-14', monthly: null, bills: null });
    expect(dueKinds(new Date('2026-07-15T00:30:00Z'), 'America/New_York').daily).toBe('2026-07-14');
    expect(dueKinds(new Date('2026-07-15T01:30:00Z'), 'America/New_York').daily).toBeNull(); // 21:30 in summer: already sent
  });
  it('Kyiv evening is at 18:xx UTC in winter', () => {
    expect(dueKinds(new Date('2026-12-16T18:10:00Z'), 'Europe/Kyiv').daily).toBe('2026-12-16');
    expect(dueKinds(new Date('2026-12-16T01:30:00Z'), 'Europe/Kyiv').daily).toBeNull();
  });
  it('the monthly recap comes on the 1st between 10 and 11 local', () => {
    expect(dueKinds(new Date('2026-12-01T15:20:00Z'), 'America/New_York')).toEqual({ daily: null, monthly: '2026-12-01', bills: null });
    expect(dueKinds(new Date('2026-12-02T15:20:00Z'), 'America/New_York').monthly).toBeNull();
    expect(dueKinds(new Date('2026-11-30T01:00:00Z'), 'Asia/Tokyo').monthly).toBeNull(); // 10:00 on the 30th
    expect(dueKinds(new Date('2026-12-01T01:00:00Z'), 'Asia/Tokyo').monthly).toBe('2026-12-01');
  });
  it('a missing or unknown zone reads as New York', () => {
    expect(zoneOr(null)).toBe('America/New_York');
    expect(zoneOr('Mars/Olympus_Mons')).toBe('America/New_York');
    expect(zoneOr('Europe/Kyiv')).toBe('Europe/Kyiv');
    expect(dueKinds(new Date('2026-01-15T01:30:00Z'), null).daily).toBe('2026-01-14');
  });
});
