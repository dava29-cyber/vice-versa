import { tr, type Dict } from '../i18n';
export interface DailyChallenge {
  key: string;
  title: string;
  desc: string;
  xp: number;
  cash: number;
}

// Titles and descriptions live in the dictionaries (`daily`), by key.
const POOL: { key: keyof Dict['daily']; xp: number }[] = [
  { key: 'voice-note', xp: 40 },
  { key: 'selfie', xp: 35 },
  { key: 'water', xp: 30 },
  { key: 'compliment', xp: 45 },
  { key: 'walk', xp: 40 },
  { key: 'note', xp: 50 },
  { key: 'cook', xp: 40 },
  { key: 'phone-free', xp: 50 },
  { key: 'song', xp: 30 },
  { key: 'memory', xp: 30 },
  { key: 'chore', xp: 50 },
  { key: 'stretch', xp: 35 },
  { key: 'plan', xp: 40 },
  { key: 'thanks', xp: 35 },
  { key: 'hug', xp: 30 },
  { key: 'new-thing', xp: 55 },
  { key: 'photo-walk', xp: 35 },
  { key: 'gif', xp: 30 },
  { key: 'bed', xp: 30 },
  { key: 'question', xp: 40 },
  { key: 'dance', xp: 45 },
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Three challenges for this player on this day. Same inputs always give the same three. */
export function dailyChallenges(userId: string, day: string): DailyChallenge[] {
  const picked: DailyChallenge[] = [];
  const used = new Set<number>();
  let seed = hash(userId + '|' + day);
  while (picked.length < 3) {
    seed = hash(String(seed));
    const i = seed % POOL.length;
    if (used.has(i)) continue;
    used.add(i);
    const { key, xp } = POOL[i];
    picked.push({ key, xp, cash: 50, ...tr().daily[key] });
  }
  return picked;
}
