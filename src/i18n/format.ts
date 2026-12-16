// Dates, times, numbers and money in the active language. Currency is always USD and time zones never change with
// the language: only how values are written does (Dec 18, 8:00 PM · 18 дек., 20:00; $1,250 · 1 250 $).
import { intl } from './index';

const nf = new Map<string, Intl.NumberFormat>();
const df = new Map<string, Intl.DateTimeFormat>();
function numFmt(opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  const k = intl() + JSON.stringify(opts);
  if (!nf.has(k)) nf.set(k, new Intl.NumberFormat(intl(), opts));
  return nf.get(k)!;
}
function dateFmt(opts: Intl.DateTimeFormatOptions): Intl.DateTimeFormat {
  const k = intl() + JSON.stringify(opts);
  if (!df.has(k)) df.set(k, new Intl.DateTimeFormat(intl(), opts));
  return df.get(k)!;
}

/** A plain 'YYYY-MM-DD' as a local noon date (no time-zone drift), or an ISO timestamp / Date as is. */
const asDate = (d: Date | string) =>
  d instanceof Date ? d : /^\d{4}-\d\d-\d\d$/.test(d) ? new Date(`${d}T12:00`) : new Date(d);

export const fmtNum = (n: number, opts: Intl.NumberFormatOptions = {}) => numFmt(opts).format(n);

/** $1,250 / $12.50 (cents only when there are cents); negative with a real minus. */
export function fmtMoney(n: number, opts: { sign?: boolean } = {}): string {
  const abs = Math.abs(n);
  const s = numFmt({ style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', minimumFractionDigits: abs % 1 ? 2 : 0, maximumFractionDigits: 2 }).format(abs);
  if (n < 0) return '−' + s;
  return opts.sign && n > 0 ? '+' + s : s;
}

/** For tight spots: exact below $100,000, then $249.3K / $1.24M (249,3 тыс. $ / 1,24 млн $). */
export function fmtMoneyCompact(n: number): string {
  const abs = Math.abs(n);
  if (abs < 100_000) return fmtMoney(n);
  const digits = abs >= 1_000_000 ? 2 : 1;
  const s = numFmt({ style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol', notation: 'compact', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(abs);
  return n < 0 ? '−' + s : s;
}

export const fmtDate = (d: Date | string, opts: Intl.DateTimeFormatOptions) => dateFmt(opts).format(asDate(d));
/** "Dec 18" · "18 дек." */
export const fmtShortDay = (d: Date | string) => fmtDate(d, { month: 'short', day: 'numeric' });
/** "8:00 PM" · "20:00", from 'HH:MM'. */
export function fmtClock(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  const d = new Date(2000, 0, 1, h, m);
  // 24-hour languages line times up as 08:05 / 20:00; 12-hour English stays 8:05 AM
  const h12 = dateFmt({ hour: 'numeric' }).resolvedOptions().hour12;
  return dateFmt({ hour: h12 ? 'numeric' : '2-digit', minute: '2-digit' }).format(d);
}
/** Short weekday names Monday first: Mon…Sun · пн…вс. */
export function fmtWeekdays(): string[] {
  return [0, 1, 2, 3, 4, 5, 6].map((i) => fmtDate(new Date(2026, 0, 5 + i, 12), { weekday: 'short' }));
}
/** First letter up: "пт, 18 дек." → "Пт, 18 дек." (English is already capitalized). */
export const capFirst = (s: string) => s.charAt(0).toLocaleUpperCase(intl()) + s.slice(1);
/** "December 2026" · "декабрь 2026" — month and year only (no "г." / "р."). */
export function fmtMonthYear(d: Date | string, month: 'long' | 'short' = 'long'): string {
  const parts = dateFmt({ month, year: 'numeric' }).formatToParts(asDate(d));
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return `${get('month')} ${get('year')}`;
}
