import { describe, expect, it } from 'vitest';
import { A, B, mkMission, mkWorld } from './fixtures';
import { filterMemories, framePhoto, memoryPlaces, memoryTimeline, monthsOf, onThisDay } from './memories';
import type { Decision, DecisionOption, FutureGoal, Memory, SavingsGoal } from './types';

let n = 0;
const mem = (p: Partial<Memory> = {}): Memory => ({
  id: 'mem' + ++n, crew_id: 'c1', created_by: A, title: 'Coney Island', note: '', day: '2026-07-04', end_day: null,
  kind: 'fun', photos: [], place_name: '', lat: null, lng: null, created_at: '', updated_at: '', ...p,
});
const done = (id: string, at: string, p = {}) =>
  mkMission({ id, status: 'completed', completed_at: at + 'T12:00:00Z', updated_at: at + 'T12:00:00Z', ...p });

describe('the timeline', () => {
  it('puts hand-made memories and completed missions together, newest first', () => {
    const w = mkWorld({
      crew: { ...mkWorld().crew, started_on: null },
      memories: [mem({ id: 'x', title: 'Our trip', day: '2026-08-10', end_day: '2026-08-20', kind: 'trip', photos: ['c1/a/1.jpg'] })],
      missions: [
        done('m1', '2026-09-01', { title: 'Flower Run', category: 'romance', proof_path: 'c1/b/2.jpg', proof_note: 'You owe me', submitted_by: B, lat: 40.7, lng: -73.9, place_name: 'Union Square' }),
        done('m2', '2026-07-01', { title: 'Groceries', category: 'errand' }),
        mkMission({ id: 'm3', status: 'active', title: 'Not yet' }),
      ],
    });
    const items = memoryTimeline(w, '2026-12-16');
    expect(items.map((i) => [i.source, i.title, i.day])).toEqual([
      ['mission', 'Flower Run', '2026-09-01'],
      ['memory', 'Our trip', '2026-08-10'],
      ['mission', 'Groceries', '2026-07-01'],
      ['missions', '', '2026-07-01'],
    ]);
    const flower = items[0];
    expect(flower).toMatchObject({ kind: 'date', photos: ['c1/b/2.jpg'], note: 'You owe me', by: B, ref: 'm1', place: { name: 'Union Square', lat: 40.7, lng: -73.9 } });
    expect(items[1]).toMatchObject({ kind: 'trip', end_day: '2026-08-20', by: A, ref: 'x', place: null });
    expect(items[2].kind).toBe('home');
    expect(items[3]).toMatchObject({ n: 1, ref: 'm2', kind: 'milestone' });
  });

  it('adds the day it started, each anniversary and round numbers of days, only up to today', () => {
    const w = mkWorld({ crew: { ...mkWorld().crew, started_on: '2024-02-29' } });
    const items = memoryTimeline(w, '2026-12-16');
    expect(items.map((i) => [i.source, i.n, i.day])).toEqual([
      ['days', 1000, '2026-11-25'],
      ['anniversary', 2, '2026-02-28'],
      ['days', 500, '2025-07-13'],
      ['anniversary', 1, '2025-02-28'],
      ['days', 100, '2024-06-08'],
      ['together', 0, '2024-02-29'],
    ]);
    expect(items.every((i) => i.kind === 'milestone')).toBe(true);
  });

  it('counts the 1st, 10th and 50th mission done together', () => {
    const missions = Array.from({ length: 12 }, (_, i) => done('m' + i, `2026-03-${String(i + 1).padStart(2, '0')}`));
    const w = mkWorld({ crew: { ...mkWorld().crew, started_on: null }, missions });
    const counts = memoryTimeline(w, '2026-12-16').filter((i) => i.source === 'missions');
    expect(counts.map((i) => [i.n, i.day, i.ref])).toEqual([[10, '2026-03-10', 'm9'], [1, '2026-03-01', 'm0']]);
  });

  it('keeps daily photos, goals reached together and decisions made', () => {
    const fut: FutureGoal = { id: 'f1', crew_id: 'c1', created_by: A, title: 'Two weeks in Japan', note: 'Kyoto!', icon: 'plane', target_day: null, savings_goal_id: null, done_at: '2026-10-02T12:00:00Z', created_at: '', updated_at: '' };
    const open: FutureGoal = { ...fut, id: 'f2', title: 'Our own place', icon: 'home', done_at: null };
    const shared: SavingsGoal = { id: 'g1', crew_id: 'c1', user_id: A, owner: null, title: 'Rainy day', target: 1000, target_day: null, tracks: 'set_aside', note: '', done_at: '2026-05-05T12:00:00Z', created_at: '', updated_at: '' };
    const mine: SavingsGoal = { ...shared, id: 'g2', owner: A, title: 'New bike' };
    const d: Decision = { id: 'd1', crew_id: 'c1', created_by: A, title: 'A cat or a dog', note: '', due_day: null, answered: [A, B], final_option_id: 'o1', final_note: 'A rescue', decided_at: '2026-04-01T12:00:00Z', decided_by: B, created_at: '', updated_at: '' };
    const o: DecisionOption = { id: 'o1', crew_id: 'c1', decision_id: 'd1', created_by: A, title: 'A dog', note: '', cost: 0, created_at: '', updated_at: '' };
    const w = mkWorld({
      crew: { ...mkWorld().crew, started_on: null },
      futures: [fut, open], goals: [shared, mine], decisions: [d, { ...d, id: 'd2', decided_at: null, final_option_id: null }], decisionOptions: [o],
      dailies: [
        { id: 'dy1', crew_id: 'c1', user_id: B, day: '2026-06-06', challenge_key: 'sunset', xp: 40, cash: 50, proof_path: 'c1/b/s.jpg', created_at: '' },
        { id: 'dy2', crew_id: 'c1', user_id: A, day: '2026-06-07', challenge_key: 'walk', xp: 40, cash: 50, proof_path: null, created_at: '' },
      ],
    });
    const items = memoryTimeline(w, '2026-12-16');
    expect(items.map((i) => [i.source, i.title, i.day, i.kind])).toEqual([
      ['future', 'Two weeks in Japan', '2026-10-02', 'trip'],
      ['daily', 'sunset', '2026-06-06', 'fun'],
      ['savings', 'Rainy day', '2026-05-05', 'milestone'],
      ['decision', 'A cat or a dog', '2026-04-01', 'milestone'],
    ]);
    expect(items[1]).toMatchObject({ photos: ['c1/b/s.jpg'], by: B });
    expect(items[3]).toMatchObject({ detail: 'A dog', note: 'A rescue', by: B, ref: 'd1' });
  });
});

describe('finding a memory', () => {
  const w = mkWorld({
    crew: { ...mkWorld().crew, started_on: '2023-12-16' },
    memories: [
      mem({ title: 'Pizza', day: '2025-12-16', kind: 'date', place_name: "Joe's Pizza", lat: 40.73, lng: -74.0, photos: ['p1'] }),
      mem({ title: 'Pizza again', day: '2026-03-01', kind: 'date', place_name: "  joe's pizza ", photos: ['p2', 'p3'] }),
      mem({ title: 'Pinned', day: '2026-04-01', kind: 'fun', lat: 40.7, lng: -73.99 }),
      mem({ title: 'Nowhere', day: '2024-12-16', kind: 'other' }),
    ],
    missions: [done('m1', '2026-02-02', { title: 'Run', category: 'challenge', proof_path: 'p4' })],
  });
  const items = memoryTimeline(w, '2026-12-16');

  it('filters by photos, category and missions', () => {
    expect(filterMemories(items, 'photos').map((i) => i.title)).toEqual(['Pizza again', 'Run', 'Pizza']);
    expect(filterMemories(items, 'date').map((i) => i.title)).toEqual(['Pizza again', 'Pizza']);
    expect(filterMemories(items, 'missions').map((i) => i.title)).toEqual(['Run']);
    expect(filterMemories(items, 'milestone').map((i) => [i.source, i.day])).toEqual([
      ['anniversary', '2026-12-16'], ['days', '2026-09-11'], ['missions', '2026-02-02'], ['anniversary', '2025-12-16'],
      ['days', '2025-04-29'], ['anniversary', '2024-12-16'], ['days', '2024-03-25'], ['together', '2023-12-16'],
    ]);
    expect(filterMemories(items, 'all')).toHaveLength(items.length);
  });

  it('groups places by name (the pinned spelling wins), else by the pin', () => {
    const places = memoryPlaces(items);
    expect(places.map((p) => [p.name, p.count, p.last, p.photo, p.lat, p.latest.title])).toEqual([
      ["Joe's Pizza", 2, '2026-03-01', 'p2', 40.73, 'Pizza again'],
      ['', 1, '2026-04-01', null, 40.7, 'Pinned'],
    ]);
    expect(filterMemories(items, 'all', places[0].key).map((i) => i.title)).toEqual(['Pizza again', 'Pizza']);
  });

  it('remembers this day in earlier years', () => {
    expect(onThisDay(items, '2026-12-16').map((i) => [i.title || i.source, i.day])).toEqual([
      ['Pizza', '2025-12-16'], ['anniversary', '2025-12-16'], ['Nowhere', '2024-12-16'], ['anniversary', '2024-12-16'],
      ['together', '2023-12-16'],
    ]);
  });

  it('groups by month, newest first', () => {
    expect(monthsOf(filterMemories(items, 'photos')).map((g) => [g.month, g.items.length])).toEqual([['2026-03', 1], ['2026-02', 1], ['2025-12', 1]]);
  });

  it('frames the chosen photo, else the latest one', () => {
    expect(framePhoto(w, items)).toBe('p2');
    expect(framePhoto({ ...w, crew: { ...w.crew, frame_photo: 'p1' } }, items)).toBe('p1');
    expect(framePhoto(mkWorld({ crew: { ...mkWorld().crew, started_on: null } }), [])).toBeNull();
  });
});
