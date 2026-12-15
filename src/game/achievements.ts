import { playerTotals } from './stats';
import type { World } from './types';

export interface Achievement {
  id: string;
  title: string;
  desc: string;
  icon: string; // lucide icon name, see components/Icon.tsx
  progress: number;
  target: number;
  unlocked: boolean;
}

type Def = Omit<Achievement, 'progress' | 'unlocked'> & {
  value: (t: ReturnType<typeof playerTotals>) => number;
};

const DEFS: Def[] = [
  { id: 'first', title: 'Opening Scene', desc: 'Complete your first mission', icon: 'clapperboard', target: 1, value: (t) => t.completed },
  { id: 'ten', title: 'Regular', desc: 'Complete 10 missions', icon: 'badge', target: 10, value: (t) => t.completed },
  { id: 'fifty', title: 'Career Criminal', desc: 'Complete 50 missions', icon: 'crown', target: 50, value: (t) => t.completed },
  { id: 'romance', title: 'Hopeless Romantic', desc: 'Complete 5 romance missions', icon: 'heart', target: 5, value: (t) => t.byCategory.romance },
  { id: 'date', title: 'Night Owl', desc: 'Complete 5 date missions', icon: 'wine', target: 5, value: (t) => t.byCategory.date },
  { id: 'adventure', title: 'Explorer', desc: 'Complete 5 adventures', icon: 'compass', target: 5, value: (t) => t.byCategory.adventure },
  { id: 'challenge', title: 'Daredevil', desc: 'Win 5 challenges', icon: 'zap', target: 5, value: (t) => t.byCategory.challenge },
  { id: 'errand', title: 'Supply Run', desc: 'Complete 10 errands', icon: 'bag', target: 10, value: (t) => t.byCategory.errand },
  { id: 'heist', title: 'Crew Goals', desc: 'Pull off 3 co-op heists', icon: 'gem', target: 3, value: (t) => t.coop },
  { id: 'secret', title: 'Classified', desc: 'Complete a secret mission', icon: 'eye', target: 1, value: (t) => t.secrets },
  { id: 'proof', title: 'Paparazzi', desc: 'Submit 10 photo proofs', icon: 'camera', target: 10, value: (t) => t.proofs },
  { id: 'sent', title: 'Mastermind', desc: 'Send 10 missions your partner takes on', icon: 'send', target: 10, value: (t) => t.sent },
  { id: 'daily', title: 'Daily Grind', desc: 'Finish 15 daily challenges', icon: 'calendar', target: 15, value: (t) => t.dailies },
  { id: 'streak3', title: 'On a Roll', desc: '3-day streak', icon: 'flame', target: 3, value: (t) => t.streak },
  { id: 'streak7', title: 'Unstoppable', desc: '7-day streak', icon: 'flame', target: 7, value: (t) => t.streak },
  { id: 'money', title: 'Money Manager', desc: 'Log your money on 20 days', icon: 'cash', target: 20, value: (t) => t.moneyDays },
  { id: 'spender', title: 'Big Spender', desc: 'Buy something in the Reward Shop', icon: 'cash', target: 1, value: (t) => t.purchases },
  { id: 'level5', title: 'Made It', desc: 'Reach level 5', icon: 'star', target: 5, value: (t) => t.level.level },
  { id: 'level10', title: 'Legend', desc: 'Reach level 10', icon: 'trophy', target: 10, value: (t) => t.level.level },
];

export function achievementsFor(world: World, userId: string, now = Date.now()): Achievement[] {
  const t = playerTotals(world, userId, now);
  return DEFS.map(({ value, ...d }) => {
    const v = value(t);
    return { ...d, progress: Math.min(v, d.target), unlocked: v >= d.target };
  });
}

export const achievementTitle = (id: string) => DEFS.find((d) => d.id === id)?.title ?? id;
