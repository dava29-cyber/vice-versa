import { tr, type Dict } from '../i18n';
import { fmtMoney } from '../i18n/format';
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

const RANKS: [number, keyof Dict['ranks']][] = [
  [1, 'tourist'],
  [3, 'local'],
  [5, 'hustler'],
  [8, 'streetLegend'],
  [12, 'heartbreaker'],
  [16, 'cityIcon'],
  [20, 'livingLegend'],
  [30, 'immortal'],
];

export function rankTitle(level: number): string {
  let key = RANKS[0][1];
  for (const [min, k] of RANKS) if (level >= min) key = k;
  return tr().ranks[key];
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
  return fmtMoney(Math.round(n));
}
