// Languages. English is the source and the default; other dictionaries load on demand.
// A new language = one dictionary file typed as `Dict` + one entry in LANGS + one loader below. Components never change.
import { useSyncExternalStore } from 'react';
import { en, type Dict } from './en';

export type { Dict };
export type Plural = { one: string; few?: string; many?: string; other: string };

export interface Lang { code: string; name: string; intl: string }
/** Shown in Settings in this order, each name in its own language. */
export const LANGS: Lang[] = [
  { code: 'en', name: 'English', intl: 'en-US' },
  { code: 'uk', name: 'Українська', intl: 'uk-UA' },
  { code: 'ru', name: 'Русский', intl: 'ru-RU' },
];
/** `xx` is a dev-only pseudo-language (never in the picker): every string wrapped and stretched, to catch untranslated or cut-off text. */
const loaders: Record<string, () => Promise<Dict>> = {
  en: async () => en,
  uk: () => import('./uk').then((m) => m.uk),
  ru: () => import('./ru').then((m) => m.ru),
  xx: () => import('./pseudo').then((m) => m.pseudo(en)),
};
export const isLang = (code: unknown): code is string => typeof code === 'string' && code in loaders;

const STORAGE = 'vv-lang';
let active = { code: 'en', dict: en as Dict, intl: 'en-US' };
const listeners = new Set<() => void>();
const cache = new Map<string, Dict>([['en', en]]);

export async function dictFor(code: string | null | undefined): Promise<Dict> {
  const c = isLang(code) ? code : 'en';
  if (!cache.has(c)) cache.set(c, await loaders[c]());
  return cache.get(c)!;
}
const intlOf = (code: string) => LANGS.find((l) => l.code === code)?.intl ?? 'en-US';

/** Switch the whole app. Remembered on this device; the store also saves it to the profile so other devices follow. */
export async function setLang(code: string): Promise<void> {
  const c = isLang(code) ? code : 'en';
  const dict = await dictFor(c);
  try { localStorage.setItem(STORAGE, c); } catch { /* private mode */ }
  if (active.code === c) return;
  active = { code: c, dict, intl: intlOf(c) };
  if (typeof document !== 'undefined') document.documentElement.lang = c === 'xx' ? 'en' : c;
  listeners.forEach((l) => l());
}

/** The language this device starts in: `?lang=` (testing), then the last choice here, then English. */
export function startLang(): string {
  try {
    const q = new URLSearchParams(location.search).get('lang');
    if (isLang(q)) return q;
    const saved = localStorage.getItem(STORAGE);
    if (isLang(saved)) return saved;
  } catch { /* no storage */ }
  return 'en';
}

export const lang = () => active.code;
export const intl = () => (active.code === 'xx' ? 'en-US' : active.intl);
/** The active dictionary, for code outside React components (game rules, labels, formatters). */
export const tr = (): Dict => active.dict;

const subscribe = (l: () => void) => { listeners.add(l); return () => listeners.delete(l); };
/** In components: `const t = useT();` then `t.jobs.title`. Re-renders when the language changes. */
export function useT(): Dict {
  return useSyncExternalStore(subscribe, () => active.dict, () => active.dict);
}
export function useLang(): string {
  return useSyncExternalStore(subscribe, () => active.code, () => active.code);
}

/** `fill('Hi {name}', { name: 'Ann' })`. Unknown placeholders stay as they are, so a typo is visible, not silent. */
export function fill(s: string, vars: Record<string, string | number> = {}): string {
  return s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** `plural(t.common.missions, 3)` → "3 missions" / "3 миссии" / "3 місії". `{n}` is the number, written the local way. */
export function plural(p: Plural, n: number, vars: Record<string, string | number> = {}, code = active.code): string {
  const loc = code === 'xx' ? 'en-US' : intlOf(code);
  const cat = new Intl.PluralRules(loc).select(n) as keyof Plural;
  const form = p[cat] ?? p.other;
  return fill(form, { n: new Intl.NumberFormat(loc).format(n), ...vars });
}

// A language picked before signing in has no profile to go to yet: remember that it was picked on purpose,
// so the profile takes it after sign-in instead of overriding it with its default.
const PENDING = 'vv-lang-pending';
export function markPendingLang(): void { try { localStorage.setItem(PENDING, '1'); } catch { /* ignore */ } }
export function takePendingLang(): boolean {
  try { const v = localStorage.getItem(PENDING) === '1'; localStorage.removeItem(PENDING); return v; } catch { return false; }
}

/** A push template ([title, body]) with its placeholders filled. */
export const pushText = (pair: readonly string[], vars: Record<string, string | number> = {}): [string, string] =>
  [fill(pair[0], vars), fill(pair[1], vars)];

/** Run `fn` as if the app were in another language (dictionary, plurals and formats), then switch straight back.
 * Used to write a push in the recipient's language. Synchronous inside, so nothing else ever sees the swap. */
export async function inLang<T>(code: string | null | undefined, fn: (t: Dict) => T): Promise<T> {
  const c = isLang(code) ? code : 'en';
  const dict = await dictFor(c);
  const prev = active;
  active = { code: c, dict, intl: intlOf(c) };
  try { return fn(dict); } finally { active = prev; }
}
