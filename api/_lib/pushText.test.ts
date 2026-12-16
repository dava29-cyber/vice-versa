import { describe, expect, it } from 'vitest';
import { cronText, langOf } from './pushText';

describe('cron push texts', () => {
  it('falls back to English for a missing or unknown language', () => {
    expect(langOf(null)).toBe('en');
    expect(langOf('de')).toBe('en');
    expect(langOf('uk')).toBe('uk');
  });

  it('keeps the English texts as they were', () => {
    const t = cronText('en');
    expect(t.daily).toEqual({ title: 'End of the day 💸', body: 'How much did you make and spend today? Log it in the Bank.' });
    expect(t.tomorrow).toBe('Tomorrow 📅');
    expect(t.monthly(new Date('2026-12-01T15:00:00Z'))).toEqual({
      title: 'November complete',
      body: 'See how much you two saved in November. Your monthly recap is ready.',
    });
  });

  it('writes the monthly recap in Russian and Ukrainian with the month in the nominative', () => {
    expect(cronText('ru').monthly(new Date('2026-12-01T15:00:00Z')).title).toBe('Ноябрь позади');
    expect(cronText('uk').monthly(new Date('2027-01-01T15:00:00Z')).title).toBe('Грудень позаду');
  });

  it('counts anniversary years with the right plural', () => {
    expect(cronText('en').anniversary(1)).toBe('Your anniversary: 1 year');
    expect(cronText('ru').anniversary(5)).toBe('Ваша годовщина: 5 лет');
    expect(cronText('ru').anniversary(2)).toBe('Ваша годовщина: 2 года');
    expect(cronText('uk').anniversary(21)).toBe('Ваша річниця: 21 рік');
  });

  it('writes times as each language does', () => {
    expect(cronText('en').clock('07:30')).toBe('7:30 AM');
    expect(cronText('en').clock('20:00')).toBe('8:00 PM');
    expect(cronText('ru').clock('07:30')).toBe('07:30');
    expect(cronText('uk').clock('20:05')).toBe('20:05');
  });
});
