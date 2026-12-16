import { describe, expect, it } from 'vitest';
import { itemsByDay, itemsOn, localDay, missionPreset, monthWeeks, nextUp, whenLabel } from './calendar';
import { mkMission, mkWorld, A } from './fixtures';
import type { CalEvent, Place } from './types';

let n = 0;
const ev = (p: Partial<CalEvent> = {}): CalEvent => ({
  id: `e${++n}`, crew_id: 'c1', created_by: A, title: 'Dinner', day: '2026-12-18', at_time: null, yearly: false,
  place_id: null, note: '', created_at: '2026-12-01T00:00:00Z', ...p,
});
const world = (events: CalEvent[], extra = {}) => mkWorld({ events, crew: { ...mkWorld().crew, started_on: '2021-08-22' }, ...extra });

describe('monthWeeks', () => {
  it('covers the month in Monday-first weeks', () => {
    const w = monthWeeks('2026-12');
    expect(w[0][0]).toBe('2026-11-30');
    expect(w.every((wk) => wk.length === 7)).toBe(true);
    expect(w[w.length - 1]).toContain('2026-12-31');
    expect(w.flat()).toContain('2026-12-01');
  });
});

describe('itemsOn', () => {
  it('shows a one-off event only on its day', () => {
    const w = world([ev()]);
    expect(itemsOn(w, '2026-12-18').map((i) => i.kind)).toEqual(['event']);
    expect(itemsOn(w, '2027-12-18')).toEqual([]);
  });
  it('repeats a yearly event, Feb 29 falling on Feb 28 in other years', () => {
    const w = world([ev({ day: '2024-02-29', yearly: true, title: 'Birthday' })]);
    expect(itemsOn(w, '2026-02-28')).toHaveLength(1);
    expect(itemsOn(w, '2026-03-01')).toHaveLength(0);
    expect(itemsOn(w, '2028-02-29')).toHaveLength(1);
    expect(itemsOn(w, '2028-02-28')).toHaveLength(0);
    expect(itemsOn(w, '2023-02-28')).toHaveLength(0);
  });
  it('marks the anniversary every year after the start, with the years', () => {
    const w = world([]);
    expect(itemsOn(w, '2026-08-22')).toEqual([{ kind: 'anniversary', years: 5 }]);
    expect(itemsOn(w, '2021-08-22')).toEqual([]);
  });
  it('shows live mission deadlines on their local day, not finished ones', () => {
    const dl = new Date(2026, 11, 18, 23, 30).toISOString();
    const live = mkMission({ status: 'active', deadline: dl, title: 'Late' });
    const done = mkMission({ status: 'completed', deadline: dl });
    const w = world([], { missions: [live, done] });
    const items = itemsOn(w, '2026-12-18');
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({ kind: 'mission', time: '23:30' });
  });
  it('orders anniversary, all-day, then by time', () => {
    const w = world([ev({ day: '2026-08-22', at_time: '20:00', title: 'Late' }), ev({ day: '2026-08-22', at_time: '09:15', title: 'Early' }), ev({ day: '2026-08-22', title: 'All day' })]);
    const labels = itemsOn(w, '2026-08-22').map((i) => (i.kind === 'event' ? i.event.title : i.kind));
    expect(labels).toEqual(['anniversary', 'All day', 'Early', 'Late']);
  });
});

describe('itemsByDay', () => {
  it('has an entry for every day in the grid', () => {
    const map = itemsByDay(world([ev()]), '2026-12');
    expect(Object.keys(map)).toHaveLength(monthWeeks('2026-12').flat().length);
    expect(map['2026-12-18']).toHaveLength(1);
  });
});

describe('nextUp', () => {
  it('finds the next event or anniversary from today', () => {
    const w = world([ev({ day: '2026-12-10', title: 'Past' }), ev({ day: '2026-12-20', title: 'Soon' })]);
    expect(nextUp(w, '2026-12-16')).toMatchObject({ day: '2026-12-20' });
    expect(nextUp(w, '2026-12-21')).toBeNull();
  });
  it('counts today', () => {
    expect(nextUp(world([ev({ day: '2026-12-16' })]), '2026-12-16')?.day).toBe('2026-12-16');
  });
});

describe('labels and presets', () => {
  it('says when', () => {
    expect(whenLabel('2026-12-18', '20:00')).toBe('Fri, Dec 18, 8:00 PM');
    expect(whenLabel('2026-12-18', null)).toBe('Fri, Dec 18');
  });
  it('says when in the reader\'s language, capitalized', async () => {
    const { setLang } = await import('../i18n');
    await setLang('ru');
    expect(whenLabel('2026-12-18', '20:00')).toBe('Пт, 18 дек., 20:00');
    await setLang('uk');
    expect(whenLabel('2026-12-18', '08:05')).toBe('Пт, 18 груд., 08:05');
    await setLang('en');
  });
  it('turns an event into a mission preset', () => {
    const place: Place = { id: 'p1', crew_id: 'c1', user_id: A, name: 'Carbone', kind: 'food', lat: 40.7, lng: -74, address: '', created_at: '' };
    const p = missionPreset(ev({ at_time: '20:00', place_id: 'p1', title: 'Dinner at Carbone' }), [place]);
    expect(p.title).toBe('Dinner at Carbone');
    expect(new Date(p.deadline!).getTime()).toBe(new Date(2026, 11, 18, 20, 0).getTime());
    expect(p).toMatchObject({ lat: 40.7, lng: -74, place_name: 'Carbone' });
    const q = missionPreset(ev(), []);
    expect(new Date(q.deadline!).getTime()).toBe(new Date(2026, 11, 18, 23, 59).getTime());
    expect(q.lat).toBeUndefined();
  });
  it('reads a local day', () => {
    expect(localDay(new Date(2026, 0, 2, 0, 5).toISOString())).toBe('2026-01-02');
  });
});
