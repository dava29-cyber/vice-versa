/** 8-Ball rules: who shoots next, fouls, groups and how the game is won. Pure functions over the table. */
import { FOOT_Y, HEAD_Y, W, POCKET_NAMES, spotFor, type Ball } from './pool';

export type Group = 'solids' | 'stripes';
export interface PoolState {
  balls: Ball[];
  /** Each player's group once claimed. */
  groups: Record<string, Group>;
  /** Groups not yet claimed. */
  open: boolean;
  /** The break has been played. */
  broken: boolean;
  /** The player to shoot may place the cue ball anywhere. */
  ballInHand: boolean;
  fouls: number;
}
/** One shot, as the other phone needs it to play it back. */
export interface PoolMove {
  by: string;
  /** Where the cue ball was placed first (ball in hand). */
  place: { x: number; y: number } | null;
  vx: number; vy: number; spin: number;
  /** Side spin, −1 (left) to 1 (right); older moves have none. */
  side?: number;
  /** The pocket called for the 8. */
  call: number | null;
  /** What happened, for the message on the other phone. */
  note: string;
}

export const groupOf = (n: number): Group | null => (n >= 1 && n <= 7 ? 'solids' : n >= 9 && n <= 15 ? 'stripes' : null);
const other = (g: Group): Group => (g === 'solids' ? 'stripes' : 'solids');

export function leftIn(balls: Ball[], g: Group): number {
  return balls.filter((b) => groupOf(b.n) === g && !b.in).length;
}

/** Is the shooter on the 8 (their group cleared)? */
export function onEight(st: PoolState, uid: string): boolean {
  const g = st.groups[uid];
  return !st.open && !!g && leftIn(st.balls, g) === 0;
}

export function startPool(balls: Ball[]): PoolState {
  return { balls, groups: {}, open: true, broken: false, ballInHand: false, fouls: 0 };
}

export interface Judged { state: PoolState; next: string; foul: string | null; winner: string | null; note: string }

export function judge(prev: PoolState, s: {
  shooter: string; other: string; firstHit: number | null; pocketed: { n: number; pocket: number }[];
  railAfterContact: boolean; balls: Ball[]; call: number | null;
}): Judged {
  const mine = prev.open ? undefined : prev.groups[s.shooter];
  const eightShot = onEight(prev, s.shooter);
  const potted = s.pocketed.map((p) => p.n);
  const scratch = potted.includes(0);
  const eight = s.pocketed.find((p) => p.n === 8);
  let foul: string | null = null;
  if (scratch) foul = 'Scratch';
  else if (s.firstHit === null) foul = 'Missed every ball';
  else if (prev.broken && prev.open && s.firstHit === 8) foul = 'Hit the 8 first on an open table';
  else if (prev.broken && mine && !(eightShot && s.firstHit === 8) && groupOf(s.firstHit) !== mine) {
    foul = s.firstHit === 8 ? 'Hit the 8 first' : `Hit ${other(mine)} first`;
  } else if (!s.railAfterContact && potted.length === 0) foul = 'No ball reached a cushion';

  let balls = s.balls.map((b) => ({ ...b }));
  const put = (n: number, x: number, y: number) => {
    const at = spotFor(balls, x, y, n);
    balls = balls.map((b) => (b.n === n ? { n, x: at.x, y: at.y } : b));
  };

  // the 8
  if (eight) {
    if (!prev.broken) {
      put(8, W / 2, FOOT_Y);
    } else {
      const won = eightShot && !foul && s.call === eight.pocket;
      const why = !eightShot ? '8 down too early' : foul ? `8 down on a foul (${foul.toLowerCase()})` : s.call === null ? '8 down without a call' : `8 in the ${POCKET_NAMES[eight.pocket]} pocket, not the one called`;
      if (scratch) put(0, W / 2, HEAD_Y);
      return {
        state: { ...prev, balls, broken: true, ballInHand: false },
        next: won ? s.shooter : s.other, foul, winner: won ? s.shooter : s.other,
        note: won ? `8 in the ${POCKET_NAMES[eight.pocket]} pocket` : why,
      };
    }
  }
  if (scratch) put(0, W / 2, HEAD_Y);

  // groups are claimed by the first ball potted on an open table after the break
  let groups = prev.groups;
  let open = prev.open;
  let claimed: Group | null = null;
  if (prev.broken && prev.open && !foul) {
    const first = potted.map(groupOf).find((g): g is Group => !!g);
    if (first) {
      groups = { [s.shooter]: first, [s.other]: other(first) };
      open = false;
      claimed = first;
    }
  }

  const counted = !prev.broken ? potted.some((n) => n !== 0)
    : prev.open ? claimed !== null
    : potted.some((n) => groupOf(n) === mine);
  const keep = !foul && counted;
  const n = potted.filter((x) => x !== 0).length;
  const note = foul ? foul
    : claimed ? `${claimed === 'solids' ? 'Solids' : 'Stripes'} claimed`
    : !prev.broken ? (n ? `Break: ${n} down` : 'Break')
    : n ? `${n} down` : 'No ball down';
  return {
    state: { balls, groups, open, broken: true, ballInHand: !!foul, fouls: prev.fouls + (foul ? 1 : 0) },
    next: keep ? s.shooter : s.other, foul, winner: null, note,
  };
}
