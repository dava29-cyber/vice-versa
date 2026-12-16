// Appearance: night (the default look of the city), day, or follow the phone. A choice of this device,
// like brightness: two phones of the same person may differ. index.html applies it before the app
// loads (no flash); this module keeps it in step afterwards.
import { useSyncExternalStore } from 'react';

export type ThemePref = 'dark' | 'light' | 'system';
export type Theme = 'dark' | 'light';
export const THEME_PREFS: ThemePref[] = ['dark', 'light', 'system'];
const KEY = 'vv-theme';
/** Browser bar colour per theme (matches --bg). */
const BAR: Record<Theme, string> = { dark: '#07060f', light: '#f6f1fb' };

export function readPref(raw: string | null): ThemePref {
  return raw === 'light' || raw === 'system' ? raw : 'dark';
}

export function resolveTheme(pref: ThemePref, systemDark: boolean): Theme {
  return pref === 'system' ? (systemDark ? 'dark' : 'light') : pref;
}

const media = typeof window !== 'undefined' && window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
const listeners = new Set<() => void>();
let pref: ThemePref = readPref(safeGet());

function safeGet(): string | null {
  try { return localStorage.getItem(KEY); } catch { return null; }
}

export function currentTheme(): Theme {
  return resolveTheme(pref, media?.matches ?? true);
}

function apply() {
  if (typeof document === 'undefined') return;
  const t = currentTheme();
  document.documentElement.dataset.theme = t;
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', BAR[t]);
  listeners.forEach((l) => l());
}

export function setThemePref(p: ThemePref) {
  pref = p;
  try { localStorage.setItem(KEY, p); } catch { /* private mode: still applies for this visit */ }
  apply();
}

media?.addEventListener?.('change', () => { if (pref === 'system') apply(); });
// A phone that went dark while the app sat in the background: look again when it comes back.
if (typeof document !== 'undefined') document.addEventListener('visibilitychange', () => { if (pref === 'system' && document.visibilityState === 'visible') apply(); });
apply();

function subscribe(cb: () => void) { listeners.add(cb); return () => listeners.delete(cb); }

/** The chosen preference and the theme in effect; re-renders when either changes. */
export function useTheme(): { pref: ThemePref; theme: Theme } {
  const p = useSyncExternalStore(subscribe, () => pref);
  const theme = useSyncExternalStore(subscribe, currentTheme);
  return { pref: p, theme };
}
