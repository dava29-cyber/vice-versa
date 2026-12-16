import { playerTotals } from './stats';
import type { World } from './types';
import { tr, type Dict } from '../i18n';

export interface Achievement {
  id: string;
  title: string;
  desc: string;
  icon: string; // lucide icon name, see components/Icon.tsx
  progress: number;
  target: number;
  unlocked: boolean;
}

// Titles and descriptions live in the dictionaries (`ach`), by id.
type Def = Omit<Achievement, 'progress' | 'unlocked' | 'title' | 'desc' | 'id'> & {
  id: keyof Dict['ach'];
  value: (t: ReturnType<typeof playerTotals>) => number;
};

const DEFS: Def[] = [
  { id: 'first', icon: 'clapperboard', target: 1, value: (t) => t.completed },
  { id: 'ten', icon: 'badge', target: 10, value: (t) => t.completed },
  { id: 'fifty', icon: 'crown', target: 50, value: (t) => t.completed },
  { id: 'romance', icon: 'heart', target: 5, value: (t) => t.byCategory.romance },
  { id: 'date', icon: 'wine', target: 5, value: (t) => t.byCategory.date },
  { id: 'adventure', icon: 'compass', target: 5, value: (t) => t.byCategory.adventure },
  { id: 'challenge', icon: 'zap', target: 5, value: (t) => t.byCategory.challenge },
  { id: 'errand', icon: 'bag', target: 10, value: (t) => t.byCategory.errand },
  { id: 'heist', icon: 'gem', target: 3, value: (t) => t.coop },
  { id: 'secret', icon: 'eye', target: 1, value: (t) => t.secrets },
  { id: 'proof', icon: 'camera', target: 10, value: (t) => t.proofs },
  { id: 'sent', icon: 'send', target: 10, value: (t) => t.sent },
  { id: 'daily', icon: 'calendar', target: 15, value: (t) => t.dailies },
  { id: 'streak3', icon: 'flame', target: 3, value: (t) => t.streak },
  { id: 'streak7', icon: 'flame', target: 7, value: (t) => t.streak },
  { id: 'money', icon: 'cash', target: 20, value: (t) => t.moneyDays },
  { id: 'spender', icon: 'cash', target: 1, value: (t) => t.purchases },
  { id: 'level5', icon: 'star', target: 5, value: (t) => t.level.level },
  { id: 'level10', icon: 'trophy', target: 10, value: (t) => t.level.level },
];

export function achievementsFor(world: World, userId: string, now = Date.now()): Achievement[] {
  const t = playerTotals(world, userId, now);
  return DEFS.map(({ value, ...d }) => {
    const v = value(t);
    return { ...d, ...tr().ach[d.id], progress: Math.min(v, d.target), unlocked: v >= d.target };
  });
}

// Couple achievements: one set for the two of you, for goals you reach together. No XP, no cash, nothing about
// money or disagreements. Mirrors public.crew_achievement_reached() in supabase/schema.sql.
type TogetherDef = Omit<Def, 'value'> & { value: (w: World) => number };
const TOGETHER: TogetherDef[] = [
  { id: 'dream', icon: 'star', target: 1, value: (w) => (w.futures ?? []).filter((g) => g.done_at).length },
  { id: 'agreed', icon: 'scale', target: 3, value: (w) => (w.decisions ?? []).filter((d) => d.decided_at).length },
  { id: 'scrapbook', icon: 'camera', target: 10, value: (w) => (w.memories ?? []).length },
];
export type TogetherId = 'dream' | 'agreed' | 'scrapbook';

export function togetherFor(world: World): Achievement[] {
  return TOGETHER.map(({ value, ...d }) => {
    const v = value(world);
    return { ...d, ...tr().ach[d.id], progress: Math.min(v, d.target), unlocked: v >= d.target };
  });
}

export const achievementTitle = (id: string) => (tr().ach as Record<string, { title: string }>)[id]?.title ?? id;
