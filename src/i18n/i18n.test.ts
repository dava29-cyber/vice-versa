import { afterEach, describe, expect, it } from 'vitest';
import { en } from './en';
import { uk } from './uk';
import { ru } from './ru';
import { pseudo } from './pseudo';
import { LANGS, fill, plural, setLang } from './index';
import { fmtClock, fmtMoney, fmtMoneyCompact, fmtMonthYear, fmtShortDay } from './format';

type Leaf = [path: string, value: unknown];
/** A plural is { one, few?, many?, other } and nothing else (a section may have an ordinary key called "other"). */
const isPlural = (v: unknown) => !!v && typeof v === 'object' && !Array.isArray(v) && 'one' in (v as object) && 'other' in (v as object)
  && Object.keys(v as object).every((k) => ['one', 'few', 'many', 'other'].includes(k));
function leaves(v: unknown, path = ''): Leaf[] {
  if (v && typeof v === 'object' && !Array.isArray(v) && !isPlural(v)) {
    return Object.entries(v as object).flatMap(([k, x]) => leaves(x, path ? `${path}.${k}` : k));
  }
  return [[path, v]];
}
const holes = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort().join(',');
const texts = (v: unknown): string[] => (typeof v === 'string' ? [v] : Array.isArray(v) ? v.flatMap(texts) : v && typeof v === 'object' ? Object.values(v).flatMap(texts) : []);

afterEach(async () => { await setLang('en'); });

describe.each([['uk', uk], ['ru', ru]] as const)('%s dictionary', (code, dict) => {
  const want = new Map(leaves(en));
  const got = new Map(leaves(dict));

  it('has exactly the English keys', () => {
    expect([...got.keys()].sort()).toEqual([...want.keys()].sort());
  });

  it('keeps every placeholder and translates every text', () => {
    // compared per entry: a push's [title, body] may move a value from the title to the body, but never drop one
    const all = (v: unknown) => [...new Set(texts(v).flatMap((x) => holes(x).split(',').filter(Boolean)))].sort().join(',');
    for (const [path, value] of want) {
      const mine = got.get(path);
      for (const s of texts(mine)) expect(s.trim(), `${code}.${path} is empty`).not.toBe('');
      expect(all(mine), `${code}.${path}: placeholders differ from English`).toBe(all(value));
      if (Array.isArray(value)) expect((mine as unknown[]).length, `${code}.${path}: list length`).toBe(value.length);
    }
  });

  it('gives every plural the few and many forms Slavic grammar needs', () => {
    for (const [path, value] of want) {
      if (isPlural(value)) {
        const m = got.get(path) as Record<string, string>;
        expect(m.one && m.few && m.many && m.other, `${code}.${path}`).toBeTruthy();
      }
    }
  });
});

describe('plurals', () => {
  it('pick the right Russian and Ukrainian forms', () => {
    const ruDays = [1, 2, 5, 11, 21, 22, 25, 111].map((n) => plural(ru.common.days, n, {}, 'ru'));
    expect(ruDays).toEqual(['1 день', '2 дня', '5 дней', '11 дней', '21 день', '22 дня', '25 дней', '111 дней']);
    const ukDays = [1, 3, 5, 21].map((n) => plural(uk.common.days, n, {}, 'uk'));
    expect(ukDays).toEqual(['1 день', '3 дні', '5 днів', '21 день']);
    expect([1, 2].map((n) => plural(en.common.days, n, {}, 'en'))).toEqual(['1 day', '2 days']);
    expect(plural(en.common.days, 1250, {}, 'en')).toBe('1,250 days');
    expect(plural(ru.common.days, 1250, {}, 'ru')).toBe('1\u00a0250 дней');
  });

  it('fill keeps unknown placeholders visible', () => {
    expect(fill('Hi {name}, {who}', { name: 'Ann' })).toBe('Hi Ann, {who}');
  });
});

describe('formats', () => {
  it('English money is written exactly as before', async () => {
    await setLang('en');
    expect([0, 5, 12.5, 1250, -40, 99999.99].map((n) => fmtMoney(n))).toEqual(['$0', '$5', '$12.50', '$1,250', '−$40', '$99,999.99']);
    expect(fmtMoney(20, { sign: true })).toBe('+$20');
    expect([249_300, 1_240_000, -150_000].map(fmtMoneyCompact)).toEqual(['$249.3K', '$1.24M', '−$150.0K']);
  });

  it('Russian and Ukrainian keep USD and write it the local way', async () => {
    await setLang('ru');
    expect(fmtMoney(1250.5)).toBe('1 250,50 $');
    expect(fmtMoneyCompact(1_240_000)).toMatch(/^1,24 млн \$$/);
    await setLang('uk');
    expect(fmtMoney(1250)).toBe('1 250 $');
  });

  it('dates and times follow the language, months without "г." / "р."', async () => {
    await setLang('en');
    expect([fmtShortDay('2026-12-18'), fmtClock('20:00'), fmtMonthYear('2026-12-01')]).toEqual(['Dec 18', '8:00 PM', 'December 2026']);
    await setLang('ru');
    expect([fmtShortDay('2026-12-18'), fmtClock('20:00'), fmtMonthYear('2026-12-01')]).toEqual(['18 дек.', '20:00', 'декабрь 2026']);
    await setLang('uk');
    expect([fmtClock('08:05'), fmtMonthYear('2026-12-01')]).toEqual(['08:05', 'грудень 2026']);
  });
});

describe('language list', () => {
  it('starts with English and names each language in itself', () => {
    expect(LANGS.map((l) => `${l.code}:${l.name}`)).toEqual(['en:English', 'uk:Українська', 'ru:Русский']);
  });
  it('the pseudo-language wraps every text and keeps placeholders', () => {
    const x = pseudo(en);
    expect(x.common.cancel.startsWith('⟦Cancel')).toBe(true);
    expect(x.common.days.other).toContain('{n}');
  });
});

describe('inLang', () => {
  it('writes in another language and leaves the app’s language alone', async () => {
    const { inLang, lang } = await import('./index');
    const { fmtClock } = await import('./format');
    await setLang('en');
    const out = await inLang('ru', (t) => `${t.common.save} ${fmtClock('20:00')} ${plural(t.common.days, 5)}`);
    expect(out).toBe('Сохранить 20:00 5 дней');
    expect(lang()).toBe('en');
    expect(fmtClock('20:00')).toBe('8:00 PM');
    expect(await inLang('zz', (t) => t.common.save)).toBe('Save');
  });
});

describe('weekday names', () => {
  it('starts on Monday in every language', async () => {
    const { fmtWeekdays } = await import('./format');
    await setLang('en');
    expect(fmtWeekdays()).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']);
    await setLang('uk');
    expect(fmtWeekdays()).toEqual(['пн', 'вт', 'ср', 'чт', 'пт', 'сб', 'нд']);
  });
});
