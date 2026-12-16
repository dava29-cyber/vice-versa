// Bill reminders: which repeating bills a person hears about this morning. Due dates follow the same rules as
// the app (src/game/finance.ts) and the database (recurring_due): months count from the first due date and keep
// its day, or the month's last day.
import type { Lang } from './pushText.js';
import { cronText } from './pushText.js';

export interface BillRow {
  id: string; crew_id: string; owner: string | null; kind: 'made' | 'spent'; name: string; amount: number;
  cadence: 'weekly' | 'monthly' | 'yearly'; first_due: string; end_day: string | null; paid_through: string | null; remind: boolean;
}

const DAY = 86_400_000;
const toUtc = (d: string) => { const [y, m, dd] = d.split('-').map(Number); return Date.UTC(y, m - 1, dd); };
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
export const nextDay = (d: string) => iso(toUtc(d) + DAY);

function dueAt(r: Pick<BillRow, 'first_due' | 'cadence'>, n: number): string {
  if (r.cadence === 'weekly') return iso(toUtc(r.first_due) + 7 * n * DAY);
  const [y, m, d] = r.first_due.split('-').map(Number);
  const months = r.cadence === 'monthly' ? n : 12 * n;
  const ty = y + Math.floor((m - 1 + months) / 12);
  const tm = ((m - 1 + months) % 12) + 1;
  const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  return `${ty}-${String(tm).padStart(2, '0')}-${String(Math.min(d, last)).padStart(2, '0')}`;
}

export function nextDueOf(r: BillRow): string | null {
  for (let i = 0; i < 5000; i++) {
    const d = dueAt(r, i);
    if (r.end_day && d > r.end_day) return null;
    if (!r.paid_through || d > r.paid_through) return d;
  }
  return null;
}

/** One line per bill of this person (shared ones and their own) whose next due date is today or tomorrow. */
export function billLines(rows: BillRow[], member: { id: string; crew_id: string | null }, today: string, lang: Lang): string[] {
  const tomorrow = nextDay(today);
  const t = cronText(lang).bills;
  return rows
    .filter((r) => r.crew_id === member.crew_id && r.kind === 'spent' && r.remind && (r.owner == null || r.owner === member.id))
    .map((r) => ({ r, due: nextDueOf(r) }))
    .filter((x): x is { r: BillRow; due: string } => x.due === today || x.due === tomorrow)
    .sort((a, b) => a.due.localeCompare(b.due))
    .map(({ r, due }) => t.line(r.name, Number(r.amount), due === today));
}
