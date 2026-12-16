// What the chat accepts: photos (compressed on the phone first, like every photo in the app) and GIFs, sent as
// they are so they keep moving, up to 8 MB each. Up to 6 at a time; each goes as its own message.
export const GIF_MAX = 8 * 1024 * 1024;
export const MAX_PER_SEND = 6;

export type MediaCheck = { kind: 'photo' | 'gif' } | { error: 'gifTooBig' | 'notImage' };

export function checkMedia(file: { type: string; size: number }): MediaCheck {
  if (file.type === 'image/gif') return file.size > GIF_MAX ? { error: 'gifTooBig' } : { kind: 'gif' };
  if (!file.type.startsWith('image/')) return { error: 'notImage' };
  return { kind: 'photo' };
}
