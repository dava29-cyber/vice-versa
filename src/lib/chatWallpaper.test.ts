import { describe, expect, it } from 'vitest';
import { readWallpaper } from './chatWallpaper';

describe('chat wallpaper setting', () => {
  it('is on until someone turns it off', () => {
    expect(readWallpaper(null)).toBe(true);
    expect(readWallpaper('1')).toBe(true);
  });
  it('is off only when stored as off', () => {
    expect(readWallpaper('0')).toBe(false);
  });
});
