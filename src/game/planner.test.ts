import { describe, expect, it } from 'vitest';
import { A, B, mkMission, mkWorld } from './fixtures';
import { itemsOn, nextUp } from './calendar';
import { matchesFilter, nextDueAfter, taskDue, taskOccursOn, taskState, todoGroups, weekDays, weekStart } from './planner';
import type { Recurring, Task } from './types';

let n = 0;
const task = (p: Partial<Task> = {}): Task => ({
  id: 't' + ++n, crew_id: 'c1', created_by: A, list_id: null, title: 'Laundry', note: '', assignee: null,
  due_day: null, at_time: null, repeat: 'none', repeat_anchor: null, remind: false, done_at: null, done_by: null,
  last_done_on: null, last_done_by: null, mission_id: null, created_at: '2026-12-01T10:00:00Z', updated_at: '', ...p,
});

describe('repeats', () => {
  it('counts from the anchor; months clamp and come back', () => {
    expect([0, 1, 2].map((i) => taskDue('2027-01-31', 'monthly', i))).toEqual(['2027-01-31', '2027-02-28', '2027-03-31']);
    expect(taskDue('2027-01-02', 'weekly', 2)).toBe('2027-01-16');
    expect(taskDue('2027-01-02', 'daily', 3)).toBe('2027-01-05');
  });

  it('ticking a chore off moves it past the later of its date and today, like the server', () => {
    const t = task({ due_day: '2027-01-09', repeat: 'weekly', repeat_anchor: '2027-01-02' });
    expect(nextDueAfter(t, '2027-01-07')).toBe('2027-01-16'); // early: the next week
    expect(nextDueAfter(t, '2027-01-24')).toBe('2027-01-30'); // late: the first one after today
    const m = task({ due_day: '2027-02-28', repeat: 'monthly', repeat_anchor: '2027-01-31' });
    expect(nextDueAfter(m, '2027-02-28')).toBe('2027-03-31');
  });

  it('shows a chore on its date and on later repeats, never before its current date', () => {
    const t = task({ due_day: '2027-01-09', repeat: 'weekly', repeat_anchor: '2027-01-02' });
    expect(taskOccursOn(t, '2027-01-02')).toBe(false);
    expect(taskOccursOn(t, '2027-01-09')).toBe(true);
    expect(taskOccursOn(t, '2027-01-16')).toBe(true);
    expect(taskOccursOn(t, '2027-01-17')).toBe(false);
    expect(taskOccursOn(task({ due_day: '2027-01-09' }), '2027-01-09')).toBe(true);
    expect(taskOccursOn(task({ due_day: '2027-01-09', done_at: '2027-01-08T10:00:00Z' }), '2027-01-09')).toBe(false);
  });

  it('a daily chore shows only on its next date (no dot on every day of the month)', () => {
    const t = task({ due_day: '2027-01-09', repeat: 'daily', repeat_anchor: '2027-01-01' });
    expect(taskOccursOn(t, '2027-01-09')).toBe(true);
    expect(taskOccursOn(t, '2027-01-10')).toBe(false);
  });
});

describe('a to-do that became a mission', () => {
  it('is done when the mission is, open again when the mission did not happen', () => {
    const live = mkMission({ id: 'm1', status: 'active' });
    const done = mkMission({ id: 'm2', status: 'completed' });
    const failed = mkMission({ id: 'm3', status: 'failed' });
    const missions = [live, done, failed];
    expect(taskState(task({ mission_id: 'm1' }), missions)).toBe('mission');
    expect(taskState(task({ mission_id: 'm2' }), missions)).toBe('done');
    expect(taskState(task({ mission_id: 'm3' }), missions)).toBe('open');
    expect(taskState(task({ mission_id: 'gone' }), missions)).toBe('open');
    expect(taskState(task({ done_at: '2027-01-01T00:00:00Z' }), missions)).toBe('done');
  });

  it('shows in the calendar only as the mission', () => {
    const m = mkMission({ id: 'm1', status: 'active', deadline: '2027-01-09T18:00:00' });
    const w = mkWorld({ missions: [m], tasks: [task({ title: 'Call landlord', due_day: '2027-01-09', mission_id: 'm1' })] });
    expect(itemsOn(w, '2027-01-09').map((i) => i.kind)).toEqual(['mission']);
  });
});

describe('who takes care of it', () => {
  it('filters mine, the partner\'s and the shared ones', () => {
    const mine = task({ assignee: A }), theirs = task({ assignee: B }), ours = task();
    expect([mine, theirs, ours].filter((t) => matchesFilter(t, 'mine', A))).toEqual([mine]);
    expect([mine, theirs, ours].filter((t) => matchesFilter(t, 'partner', A))).toEqual([theirs]);
    expect([mine, theirs, ours].filter((t) => matchesFilter(t, 'shared', A))).toEqual([ours]);
    expect([mine, theirs, ours].filter((t) => matchesFilter(t, 'all', A))).toHaveLength(3);
  });
});

describe('to-do groups', () => {
  it('sorts into late, today, soon, some day and recently done; list items stay out', () => {
    const w = mkWorld({
      tasks: [
        task({ title: 'late', due_day: '2027-01-05' }),
        task({ title: 'today 9', due_day: '2027-01-08', at_time: '09:00' }),
        task({ title: 'today', due_day: '2027-01-08' }),
        task({ title: 'soon b', due_day: '2027-01-20' }),
        task({ title: 'soon a', due_day: '2027-01-10' }),
        task({ title: 'someday' }),
        task({ title: 'done', done_at: '2027-01-07T10:00:00Z' }),
        task({ title: 'done long ago', done_at: '2026-11-01T10:00:00Z' }),
        task({ title: 'milk', list_id: 'l1' }),
      ],
    });
    const g = todoGroups(w, '2027-01-08', 'all', A);
    const titles = (xs: Task[]) => xs.map((t) => t.title);
    expect(titles(g.late)).toEqual(['late']);
    expect(titles(g.today)).toEqual(['today', 'today 9']);
    expect(titles(g.soon)).toEqual(['soon a', 'soon b']);
    expect(titles(g.someday)).toEqual(['someday']);
    expect(titles(g.done)).toEqual(['done']);
  });
});

describe('the week', () => {
  it('starts on Monday', () => {
    expect(weekStart('2027-01-08')).toBe('2027-01-04'); // a Friday
    expect(weekStart('2027-01-04')).toBe('2027-01-04');
    expect(weekStart('2027-01-10')).toBe('2027-01-04'); // Sunday
  });

  it('brings to-dos, events, mission deadlines and bills into each day', () => {
    const bill: Recurring = {
      id: 'r1', crew_id: 'c1', user_id: A, owner: null, kind: 'spent', name: 'Rent', amount: 2400, category: 'rent',
      cadence: 'monthly', first_due: '2026-12-06', end_day: null, paid_through: null, remind: true, created_at: '', updated_at: '',
    };
    const w = mkWorld({
      recurring: [bill],
      events: [{ id: 'e1', crew_id: 'c1', created_by: A, title: 'Dinner', day: '2027-01-06', at_time: '20:00', yearly: false, place_id: null, note: '', created_at: '' }],
      tasks: [task({ title: 'Laundry', due_day: '2027-01-09', repeat: 'weekly', repeat_anchor: '2027-01-02' })],
    });
    const days = weekDays(w, '2027-01-04');
    expect(days.map((d) => d.day)).toEqual(['2027-01-04', '2027-01-05', '2027-01-06', '2027-01-07', '2027-01-08', '2027-01-09', '2027-01-10']);
    const on = (d: string) => days.find((x) => x.day === d)!.items.map((i) => i.kind);
    expect(on('2027-01-06')).toEqual(['bill', 'event']);
    expect(on('2027-01-09')).toEqual(['task']);
  });

  it('a paid bill leaves the day; Next up still shows only events and the anniversary', () => {
    const bill: Recurring = {
      id: 'r1', crew_id: 'c1', user_id: A, owner: null, kind: 'spent', name: 'Rent', amount: 2400, category: 'rent',
      cadence: 'monthly', first_due: '2027-01-06', end_day: null, paid_through: '2027-01-06', remind: true, created_at: '', updated_at: '',
    };
    const w = mkWorld({ recurring: [bill], tasks: [task({ due_day: '2027-01-07' })] });
    expect(itemsOn(w, '2027-01-06')).toEqual([]);
    expect(nextUp(w, '2027-01-05', 5)).toBeNull();
  });
});
