/**
 * Skyline: stack floors of a skyscraper. A floor slides over the tower; tap to drop it. Whatever hangs over
 * the edge is cut off and falls, the next floor is the size of what was left, a drop within PERFECT keeps
 * the full size, and a floor that misses the tower completely ends the game.
 * Floors are footprints on the ground plane: x, z are the near corner, w along x, d along z.
 */
export const BASE = 100;
/** How close (in units) a drop must be to count as perfect. */
export const PERFECT = 4;
export const FLOOR_H = 22;

export interface Floor { x: number; z: number; w: number; d: number }
export type Axis = 'x' | 'z';

export const startTower = (): Floor[] => [{ x: 0, z: 0, w: BASE, d: BASE }];
/** Floors alternate direction: odd levels slide along x, even along z. */
export const axisFor = (level: number): Axis => (level % 2 ? 'x' : 'z');
/** Alternate the side it comes from, so it does not always start on the same corner. */
export const sideFor = (level: number): 1 | -1 => (Math.floor((level - 1) / 2) % 2 ? -1 : 1);

export function speedAt(level: number): number {
  return Math.min(320, 140 + Math.max(0, level - 1) * 5);
}

/** Offset of the sliding floor from the floor below at `t` seconds into the turn. Starts at -1.5 floors. */
export function slidePos(t: number, level: number): number {
  const span = 1.5 * BASE;
  const u = (Math.max(0, t) * speedAt(level)) % (4 * span);
  return u < 2 * span ? -span + u : 3 * span - u;
}

export interface Drop { placed: Floor | null; cut: Floor | null; perfect: boolean }

/** Drop a floor the size of `top`, shifted by `offset` along `axis`. */
export function dropBlock(top: Floor, axis: Axis, offset: number): Drop {
  const size = axis === 'x' ? top.w : top.d;
  const start = axis === 'x' ? top.x : top.z;
  if (Math.abs(offset) <= PERFECT) return { placed: { ...top }, cut: null, perfect: true };
  const moved: Floor = axis === 'x' ? { ...top, x: top.x + offset } : { ...top, z: top.z + offset };
  const overlap = size - Math.abs(offset);
  if (overlap <= 0) return { placed: null, cut: moved, perfect: false };
  const lo = Math.max(start, start + offset);
  const r = (n: number) => Math.round(n * 1000) / 1000;
  const placed: Floor = axis === 'x' ? { ...top, x: r(lo), w: r(overlap) } : { ...top, z: r(lo), d: r(overlap) };
  const cutStart = offset > 0 ? start + size : start + offset;
  const cut: Floor = axis === 'x' ? { ...top, x: r(cutStart), w: r(Math.abs(offset)) } : { ...top, z: r(cutStart), d: r(Math.abs(offset)) };
  return { placed, cut, perfect: false };
}

/** A two-player tower, as both phones see it. */
export interface SkylineState { floors: Floor[]; perfects: number }
/** One drop: who, where it stopped and whether it was perfect, so the other phone can replay it. */
export interface SkylineMove { by: string; level: number; offset: number; t: number }
