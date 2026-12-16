import { describe, expect, it } from 'vitest';
import { remindersFor, tomorrowOf } from './calendar';

const e = (title: string, day: string, at_time: string | null = null, yearly = false) => ({ title, day, at_time, yearly });

describe('remindersFor', () => {
  it('lists tomorrow’s plans, the timed ones by time, with the anniversary first', () => {
    const lines = remindersFor([e('Dinner at Carbone', '2026-12-18', '20:00'), e('Gym', '2026-12-18', '07:30'), e('Other day', '2026-12-19')], '2021-12-18', '2026-12-18');
    expect(lines).toEqual(['Your anniversary: 5 years', 'Gym · 7:30 AM', 'Dinner at Carbone · 8:00 PM']);
  });
  it('repeats yearly plans, Feb 29 on Feb 28 in other years', () => {
    expect(remindersFor([e('Birthday', '1996-02-29', null, true)], null, '2027-02-28')).toEqual(['Birthday']);
    expect(remindersFor([e('Birthday', '1996-02-29', null, true)], null, '2028-02-28')).toEqual([]);
    expect(remindersFor([e('Birthday', '1996-02-29', null, true)], null, '2028-02-29')).toEqual(['Birthday']);
  });
  it('says nothing on a quiet day, nor on the day they got together', () => {
    expect(remindersFor([e('Later', '2026-12-25')], '2026-12-18', '2026-12-18')).toEqual([]);
  });
});

describe('remindersFor in other languages', () => {
  it('writes the anniversary and the times in the reader’s language, and the titles as written', () => {
    const lines = remindersFor([e('Ужин', '2026-12-18', '20:00')], '2021-12-18', '2026-12-18', 'ru');
    expect(lines).toEqual(['Ваша годовщина: 5 лет', 'Ужин · 20:00']);
  });
});

describe('tomorrowOf', () => {
  it('rolls over months and years', () => {
    expect(tomorrowOf('2026-12-31')).toBe('2027-01-01');
    expect(tomorrowOf('2028-02-28')).toBe('2028-02-29');
  });
});

describe('evening reminder dates', () => {
  it('tomorrow crosses months, years and Feb 29', () => {
    expect(tomorrowOf('2027-12-31')).toBe('2028-01-01');
    expect(tomorrowOf('2028-02-28')).toBe('2028-02-29');
    expect(tomorrowOf('2027-02-28')).toBe('2027-03-01');
    expect(tomorrowOf('2027-03-13')).toBe('2027-03-14');
  });
});
