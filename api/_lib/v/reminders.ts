// Reminders V proposes: a card the person confirms. The cron delivers due ones with a fixed push text,
// without calling any model.
import type { Lang, ToolDef } from './types.js';

export const REMINDER_TOOL: ToolDef = {
  name: 'propose_reminder',
  description: 'Propose a reminder for the person who asked. Use only when they explicitly ask to be reminded. They confirm it on a card; nothing is set until they do.',
  input_schema: {
    type: 'object',
    properties: {
      text: { type: 'string', description: 'What to remind them of, in their language, under 120 characters.' },
      date: { type: 'string', description: 'Local date, YYYY-MM-DD.' },
      hour: { type: 'integer', minimum: 0, maximum: 23, description: 'Local hour, 0-23. Use 9 if they gave no time.' },
    },
    required: ['text', 'date', 'hour'],
    additionalProperties: false,
  },
};

/** `for`: the person who asked; only they can confirm it (the database checks). */
export interface ReminderCard { type: 'reminder'; for: string; text: string; due_at: string; local: string }

/** The UTC moment of a local date and hour in a time zone (handles daylight saving by asking Intl). */
export function localToUtc(date: string, hour: number, timeZone: string): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  if (!m || !Number.isInteger(hour) || hour < 0 || hour > 23) return null;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const guess = Date.UTC(y, mo - 1, d, hour);
  const check = new Date(guess);
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null; // 2026-02-30
  let tz = timeZone;
  try { new Intl.DateTimeFormat('en-US', { timeZone: tz }); } catch { tz = 'America/New_York'; }
  const offset = (at: number) => {
    const p = new Intl.DateTimeFormat('en-US', {
      timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date(at));
    const g = (t: string) => Number(p.find((x) => x.type === t)?.value);
    return Date.UTC(g('year'), g('month') - 1, g('day'), g('hour') % 24, g('minute')) - at;
  };
  let at = guess - offset(guess);
  at = guess - offset(at); // second pass settles the hour around a daylight-saving change
  return new Date(at);
}

/** Turns what the model proposed into a card, or null if it isn't a valid reminder for the next 400 days. */
export function reminderCard(input: unknown, forUser: string, now: Date, timeZone: string): ReminderCard | null {
  if (!input || typeof input !== 'object') return null;
  const i = input as { text?: unknown; date?: unknown; hour?: unknown };
  const text = typeof i.text === 'string' ? i.text.replace(/\s+/g, ' ').trim().slice(0, 200) : '';
  const hour = typeof i.hour === 'number' ? i.hour : Number.NaN;
  if (!text || typeof i.date !== 'string') return null;
  const due = localToUtc(i.date, hour, timeZone);
  if (!due) return null;
  const ms = due.getTime() - now.getTime();
  if (ms <= 0 || ms > 400 * 86400_000) return null;
  return { type: 'reminder', for: forUser, text, due_at: due.toISOString(), local: `${i.date} ${String(hour).padStart(2, '0')}:00` };
}

const PUSH = {
  en: { title: 'Reminder', hidden: 'You have a reminder' },
  uk: { title: 'Нагадування', hidden: 'У тебе є нагадування' },
  ru: { title: 'Напоминание', hidden: 'У тебя есть напоминание' },
} as const;

/** The push for a due reminder. The text shows only with full lock-screen previews; otherwise it stays in the app. */
export function reminderPush(lang: Lang, preview: boolean, text: string, vName: string): { title: string; body: string } {
  const p = PUSH[lang] ?? PUSH.en;
  const name = vName.replace(/[\r\n]/g, ' ').trim().slice(0, 20) || 'V';
  return preview ? { title: `${name} · ${p.title}`, body: text.slice(0, 200) } : { title: p.title, body: p.hidden };
}
