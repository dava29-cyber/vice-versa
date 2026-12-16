import { describe, expect, it } from 'vitest';
import { taskLines, type TaskRow } from './tasks';

const row = (p: Partial<TaskRow>): TaskRow => ({
  id: 't', crew_id: 'c1', assignee: null, title: 'Laundry', due_day: '2027-02-01', at_time: null, remind: true,
  done_at: null, list_id: null, mission_id: null, ...p,
});

describe('who hears about which to-do in the morning', () => {
  const rows = [
    row({ id: 'both', title: 'Water the plants' }), // either of us: both hear
    row({ id: 'a', assignee: 'A', title: 'Call the landlord', at_time: '14:30' }),
    row({ id: 'b', assignee: 'B', title: 'Book the dentist' }),
    row({ id: 'quiet', remind: false, title: 'Quiet' }),
    row({ id: 'tomorrow', due_day: '2027-02-02', title: 'Tomorrow' }),
    row({ id: 'done', done_at: '2027-02-01T08:00:00Z', title: 'Done already' }),
    row({ id: 'mission', mission_id: 'm1', title: 'Now a mission' }),
    row({ id: 'other', crew_id: 'c2', title: 'Not ours' }),
  ];
  it('the to-dos due today that are theirs or either of ours, timed ones with their time', () => {
    expect(taskLines(rows, { id: 'A', crew_id: 'c1' }, '2027-02-01', 'en')).toEqual(['Water the plants', 'Call the landlord · 2:30 PM']);
    expect(taskLines(rows, { id: 'B', crew_id: 'c1' }, '2027-02-01', 'ru')).toEqual(['Water the plants', 'Book the dentist']);
    expect(taskLines(rows, { id: 'A', crew_id: 'c1' }, '2027-02-01', 'uk')[1]).toBe('Call the landlord · 14:30');
  });
});
