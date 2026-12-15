/** Total XP needed to reach `level` (level 1 = 0 XP). */
export function levelThreshold(level: number): number {
  return 50 * (level - 1) * level;
}

export interface LevelInfo {
  level: number;
  floor: number; // XP at start of this level
  next: number; // XP needed for next level
  progress: number; // 0..1 within level
}

export function levelInfo(xp: number): LevelInfo {
  const safe = Math.max(0, Math.floor(xp));
  let level = 1;
  while (levelThreshold(level + 1) <= safe) level++;
  const floor = levelThreshold(level);
  const next = levelThreshold(level + 1);
  return { level, floor, next, progress: (safe - floor) / (next - floor) };
}

const RANKS: [number, string][] = [
  [1, 'Tourist'],
  [3, 'Local'],
  [5, 'Hustler'],
  [8, 'Street Legend'],
  [12, 'Heartbreaker'],
  [16, 'City Icon'],
  [20, 'Living Legend'],
  [30, 'Immortal'],
];

export function rankTitle(level: number): string {
  let title = RANKS[0][1];
  for (const [min, name] of RANKS) if (level >= min) title = name;
  return title;
}

const XP = [50, 100, 175, 275, 400];
const CASH = [100, 250, 500, 1000, 2000];

export function missionRewards(difficulty: number): { xp: number; cash: number } {
  const d = Math.min(5, Math.max(1, Math.round(difficulty))) - 1;
  return { xp: XP[d], cash: CASH[d] };
}

/** XP the mission creator earns when a mission they wrote is completed. */
export const DIRECTOR_XP = 15;

export function formatCash(n: number): string {
  return '$' + Math.round(n).toLocaleString('en-US');
}
