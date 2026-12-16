import type { Mission } from './types';
import { fill, tr } from '../i18n';

const HOUR = 3600_000;

/** Wanted-level stars (0..5) showing how much heat a mission is under as its deadline nears. */
export function wantedStars(
  m: Pick<Mission, 'deadline' | 'created_at' | 'status'>,
  now: number,
): number {
  if (!m.deadline) return 0;
  if (m.status !== 'offered' && m.status !== 'active') return 0;
  const end = Date.parse(m.deadline);
  const start = Date.parse(m.created_at);
  const left = end - now;
  if (left <= 0) return 5;
  if (left < HOUR) return 4;
  const total = Math.max(end - start, 1);
  const frac = left / total;
  if (frac <= 0.05) return 4;
  if (frac <= 0.15) return 3;
  if (frac <= 0.3) return 2;
  if (frac <= 0.5) return 1;
  return 0;
}

export function timeLeftLabel(deadline: string | null, now: number): string {
  const t = tr().wanted;
  if (!deadline) return t.noDeadline;
  const ms = Date.parse(deadline) - now;
  if (ms <= 0) return t.overdue;
  const m = Math.floor(ms / 60000);
  if (m < 60) return fill(t.minutes, { m });
  const h = Math.floor(m / 60);
  if (h < 48) return fill(t.hours, { h, m: m % 60 });
  return fill(t.days, { d: Math.floor(h / 24) });
}
