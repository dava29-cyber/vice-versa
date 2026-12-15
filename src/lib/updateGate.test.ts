import { describe, expect, it } from 'vitest';
import { appIsIdle } from './updateGate';

// a page that has exactly the elements listed
const page = (present: string[]) => ({
  querySelector: (sel: string) => (sel.split(',').some((s) => present.includes(s.trim())) ? {} : null),
  activeElement: null,
}) as unknown as Document;

describe('appIsIdle', () => {
  it('is idle on a bare screen', () => expect(appIsIdle(page([]))).toBe(true));
  it('waits while a sheet is open', () => expect(appIsIdle(page(['.sheet-wrap']))).toBe(false));
  it('waits while a confirmation is on screen', () => expect(appIsIdle(page(['.confirm-wrap']))).toBe(false));
});
