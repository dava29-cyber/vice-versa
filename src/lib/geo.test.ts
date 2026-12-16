import { afterEach, describe, expect, it } from 'vitest';
import { formatDistance } from './geo';
import { setLang } from '../i18n';

afterEach(async () => { await setLang('en'); });

describe('formatDistance', () => {
  it('keeps English as it was', () => {
    expect(formatDistance(123)).toBe('120 m');
    expect(formatDistance(1234)).toBe('1.2 km');
    expect(formatDistance(23456)).toBe('23 km');
  });
  it('writes units in the reader\'s language', async () => {
    await setLang('ru');
    expect(formatDistance(123)).toBe('120 м');
    expect(formatDistance(1234)).toBe('1,2 км');
    await setLang('uk');
    expect(formatDistance(23456)).toBe('23 км');
  });
});
