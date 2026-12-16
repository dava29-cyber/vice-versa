// Tomorrow's calendar lines for the evening reminder. Mirrors src/game/calendar.ts (the app's view):
// one-off plans on their day, yearly ones every year (Feb 29 falls on Feb 28 in other years),
// and the anniversary of the day the couple got together.
export interface PlanRow { title: string; day: string; at_time: string | null; yearly: boolean }

const isLeap = (y: number) => (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
const pad = (n: number) => String(n).padStart(2, '0');

function yearlyOn(start: string, day: string): boolean {
  if (day < start) return false;
  const [, sm, sd] = start.split('-').map(Number);
  const [y, m, d] = day.split('-').map(Number);
  if (sm === 2 && sd === 29 && !isLeap(y)) return m === 2 && d === 28;
  return sm === m && sd === d;
}

export function tomorrowOf(day: string): string {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + 1));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

const clock = (t: string) => { const [h, m] = t.split(':').map(Number); return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`; };

/** The lines for `day`: the anniversary first, then all-day plans, then timed ones by time. */
export function remindersFor(events: PlanRow[], startedOn: string | null, day: string): string[] {
  const lines: string[] = [];
  if (startedOn && startedOn < day && yearlyOn(startedOn, day)) {
    const years = Number(day.slice(0, 4)) - Number(startedOn.slice(0, 4));
    lines.push(`Your anniversary: ${years} ${years === 1 ? 'year' : 'years'}`);
  }
  const on = events.filter((e) => (e.yearly ? yearlyOn(e.day, day) : e.day === day));
  for (const e of on.filter((x) => !x.at_time)) lines.push(e.title);
  for (const e of on.filter((x) => x.at_time).sort((a, b) => (a.at_time! < b.at_time! ? -1 : 1))) lines.push(`${e.title} · ${clock(e.at_time!)}`);
  return lines;
}
