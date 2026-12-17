// The chat's wallpaper (a faint city pattern behind the messages): on unless this phone turned it off.
// A per-device look, like the theme, so it lives in localStorage and every open screen hears a change.
import { useEffect, useState } from 'react';

const KEY = 'vv-chat-wall';
const EVENT = 'vv-chat-wall';

/** The stored value read as a setting: only '0' means off. */
export const readWallpaper = (v: string | null): boolean => v !== '0';

const get = () => { try { return readWallpaper(localStorage.getItem(KEY)); } catch { return true; } };

export function useChatWallpaper(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(get);
  useEffect(() => {
    const h = () => setOn(get());
    addEventListener(EVENT, h);
    addEventListener('storage', h);
    return () => { removeEventListener(EVENT, h); removeEventListener('storage', h); };
  }, []);
  const set = (v: boolean) => {
    try { localStorage.setItem(KEY, v ? '1' : '0'); } catch { /* private mode: this visit only */ }
    setOn(v);
    dispatchEvent(new Event(EVENT));
  };
  return [on, set];
}
