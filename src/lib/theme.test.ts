import { describe, expect, it } from 'vitest';
import { readPref, resolveTheme } from './theme';

describe('appearance', () => {
  it('dark unless the person picks otherwise', () => {
    expect(readPref(null)).toBe('dark');
    expect(readPref('nonsense')).toBe('dark');
    expect(readPref('light')).toBe('light');
    expect(readPref('system')).toBe('system');
  });
  it('auto follows the phone', () => {
    expect(resolveTheme('system', true)).toBe('dark');
    expect(resolveTheme('system', false)).toBe('light');
    expect(resolveTheme('light', true)).toBe('light');
    expect(resolveTheme('dark', false)).toBe('dark');
  });
});
