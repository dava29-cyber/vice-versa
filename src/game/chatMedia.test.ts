import { describe, expect, it } from 'vitest';
import { checkMedia, GIF_MAX } from './chatMedia';

const MB = 1024 * 1024;
describe('checkMedia', () => {
  it('a GIF up to 8 MB goes as it is', () => {
    expect(checkMedia({ type: 'image/gif', size: 7 * MB })).toEqual({ kind: 'gif' });
    expect(checkMedia({ type: 'image/gif', size: GIF_MAX })).toEqual({ kind: 'gif' });
  });
  it('a bigger GIF is refused', () => {
    expect(checkMedia({ type: 'image/gif', size: 9 * MB })).toEqual({ error: 'gifTooBig' });
  });
  it('other pictures are photos (compressed before they go)', () => {
    expect(checkMedia({ type: 'image/jpeg', size: 12 * MB })).toEqual({ kind: 'photo' });
    expect(checkMedia({ type: 'image/heic', size: 3 * MB })).toEqual({ kind: 'photo' });
  });
  it('anything else is not a picture', () => {
    expect(checkMedia({ type: 'text/plain', size: 10 })).toEqual({ error: 'notImage' });
    expect(checkMedia({ type: '', size: 10 })).toEqual({ error: 'notImage' });
  });
});
