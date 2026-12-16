// Reminders follow each person's own clock. Vercel calls /api/cron?job=hourly once in every UTC hour
// (24 daily crons in vercel.json; on the free plan each lands somewhere inside its hour), and this
// decides who is due: the evening reminder in the 20:00 hour, the monthly recap on the 1st at 10:00,
// bills due today or tomorrow at 9:00.
export const FALLBACK_ZONE = 'America/New_York';
const EVENING_HOUR = 20;
const RECAP_HOUR = 10;
const BILLS_HOUR = 9;

/** The person's zone if this server knows it, otherwise New York (where the app started). */
export function zoneOr(z: string | null | undefined): string {
  if (!z || z.length > 64) return FALLBACK_ZONE;
  try {
    new Intl.DateTimeFormat('en', { timeZone: z });
    return z;
  } catch {
    return FALLBACK_ZONE;
  }
}

/** Local day (YYYY-MM-DD) and hour (0–23) at `now` in `zone`. */
export function localParts(now: Date, zone: string): { day: string; hour: number } {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23',
  }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? '';
  return { day: `${get('year')}-${get('month')}-${get('day')}`, hour: Number(get('hour')) };
}

/** Which reminders are due for a person in this hour, each with the local day it belongs to. */
export function dueKinds(now: Date, zone: string | null | undefined): { daily: string | null; monthly: string | null; bills: string | null } {
  const { day, hour } = localParts(now, zoneOr(zone));
  return {
    daily: hour === EVENING_HOUR ? day : null,
    monthly: hour === RECAP_HOUR && day.endsWith('-01') ? day : null,
    bills: hour === BILLS_HOUR ? day : null,
  };
}
