/**
 * V as an opponent. Every move is worked out on the phone (no AI service, nothing spent):
 * Sea Battle by where ships can still be, 8-Ball by trying the promising shots on the same physics the table uses.
 */
import { BASE, axisFor, dropBlock, sideFor, slidePos, speedAt, type SkylineMove, type SkylineState } from './skyline';
import { FLEET, SIZE, type SeaShot } from './sea';
import { FOOT_Y, L, MAX_SPEED, POCKETS, R, W, aimLine, freeSpot, round, simulate, type Ball, type Vec } from './pool';
import { groupOf, judge, onEight, type PoolState } from './poolRules';

// Aim for the first crossing with up to 130 ms of timing error. Faster floors amplify
// the error, and a narrow ledge can cost V the game. Replay the exact same slide.
export function skylinePick(st: SkylineState, by: string, rand = Math.random) {
  const level = st.floors.length;
  const t = Math.round((1.5 * BASE / speedAt(level) + (rand() - rand()) * 0.13) * 1000) / 1000;
  const offset = Math.round(sideFor(level) * slidePos(t, level) * 100) / 100;
  const move: SkylineMove = { by, level, t, offset };
  const drop = dropBlock(st.floors[level - 1], axisFor(level), offset);
  const state: SkylineState = {
    floors: drop.placed ? [...st.floors, drop.placed] : st.floors,
    perfects: drop.perfect ? st.perfects + 1 : 0,
  };
  return { move, state, missed: !drop.placed };
}

// ─── Sea Battle ───

/** The square V fires at next: where the ships still afloat could most likely be, hunting around open hits first. */
export function seaPick(shots: SeaShot[], sunk: number[][], rand: () => number = Math.random): number {
  const shot = new Map(shots.map((s) => [s.c, s.hit]));
  const sunkCells = new Set(sunk.flat());
  const left = [...FLEET];
  for (const s of sunk) { const i = left.indexOf(s.length); if (i >= 0) left.splice(i, 1); }
  const openHits = shots.filter((s) => s.hit && !sunkCells.has(s.c)).map((s) => s.c);
  const score = new Array(SIZE * SIZE).fill(0);
  for (const len of left) {
    for (const dir of ['h', 'v'] as const) {
      for (let r = 0; r < SIZE; r++) for (let c = 0; c < SIZE; c++) {
        if (dir === 'h' ? c + len > SIZE : r + len > SIZE) continue;
        const cells = Array.from({ length: len }, (_, i) => (dir === 'h' ? r * SIZE + c + i : (r + i) * SIZE + c));
        // a ship can't lie on water already shot, nor on a ship already sunk
        if (cells.some((x) => shot.get(x) === false || sunkCells.has(x))) continue;
        const covers = cells.filter((x) => openHits.includes(x)).length;
        const w = covers ? 1 + covers * 40 : 1;
        for (const x of cells) if (!shot.has(x)) score[x] += w;
      }
    }
  }
  let best = -1, bestScore = -1;
  for (let x = 0; x < SIZE * SIZE; x++) {
    if (shot.has(x)) continue;
    // a small checkerboard lean while hunting: the smallest ship is 2 long
    const s = score[x] * (openHits.length || (Math.floor(x / SIZE) + x) % 2 === 0 ? 1 : 0.85) + rand() * 0.5;
    if (s > bestScore) { bestScore = s; best = x; }
  }
  return best;
}

// ─── 8-Ball ───

export interface BotShot { vx: number; vy: number; spin: number; side: number; call: number | null; place: Vec | null }

interface Plan { target: number; pocket: number; cue: Vec; dir: Vec; ease: number }

/** The shot V takes. `noise` is how steady V's hand is (radians of aiming error; 0 is perfect). */
export function poolPick(st: PoolState, bot: string, other: string, rand: () => number = Math.random, opts: { noise?: number } = {}): BotShot {
  const noise = opts.noise ?? 0.012;
  const balls = st.balls;
  const cue0 = balls.find((b) => b.n === 0 && !b.in) ?? null;

  if (!st.broken) {
    const from = cue0 ?? { x: W / 2, y: L * 0.75 };
    const apex = { x: W / 2 + (rand() - 0.5) * 6, y: FOOT_Y };
    const d = Math.hypot(apex.x - from.x, apex.y - from.y);
    const speed = MAX_SPEED * (0.92 + rand() * 0.08);
    return { vx: round(((apex.x - from.x) / d) * speed), vy: round(((apex.y - from.y) / d) * speed), spin: 0, side: 0, call: null, place: st.ballInHand ? from : null };
  }

  const eight = onEight(st, bot);
  const mine = st.groups[bot];
  const legal = balls.filter((b) => !b.in && b.n !== 0 && (eight ? b.n === 8 : st.open ? b.n !== 8 : groupOf(b.n) === mine));

  // the shots worth trying: each legal ball into each pocket, from where the cue ball is (or could be put)
  const plans: Plan[] = [];
  for (const t of legal) {
    for (let p = 0; p < POCKETS.length; p++) {
      const q = POCKETS[p];
      const ux0 = q.x - t.x, uy0 = q.y - t.y, ud = Math.hypot(ux0, uy0);
      const u = { x: ux0 / ud, y: uy0 / ud };
      const ghost = { x: t.x - u.x * 2 * R, y: t.y - u.y * 2 * R };
      const starts: Vec[] = [];
      if (st.ballInHand) {
        for (const back of [260, 420, 640]) {
          const c = { x: round(ghost.x - u.x * back), y: round(ghost.y - u.y * back) };
          if (freeSpot(balls, c.x, c.y, 0)) { starts.push(c); break; }
        }
      } else if (cue0) starts.push(cue0);
      for (const cue of starts) {
        const dx = ghost.x - cue.x, dy = ghost.y - cue.y, dd = Math.hypot(dx, dy);
        if (dd < 1) continue;
        const dir = { x: dx / dd, y: dy / dd };
        const cut = dir.x * u.x + dir.y * u.y; // 1 is straight in
        if (cut < 0.3) continue;
        const table = balls.map((b) => (b.n === 0 ? { n: 0, x: cue.x, y: cue.y } : b));
        const a = aimLine(table, cue, dir);
        if (a.hit !== t.n) continue;
        // the object ball's path to the pocket has to be clear too
        if (balls.some((b) => !b.in && b.n !== t.n && b.n !== 0 && segDist(b, t, q) < 2 * R)) continue;
        plans.push({ target: t.n, pocket: p, cue, dir, ease: cut * cut / (1 + (dd + ud) / 1500) });
      }
    }
  }
  plans.sort((a, b) => b.ease - a.ease);

  let best: { shot: BotShot; score: number } | null = null;
  for (const plan of plans.slice(0, 6)) {
    const dist = Math.hypot(plan.cue.x - (balls.find((b) => b.n === plan.target)!.x), plan.cue.y - (balls.find((b) => b.n === plan.target)!.y));
    for (const k of [0.75, 1.1]) {
      const speed = Math.min(MAX_SPEED, 900 + dist * 0.9 * k + 700 * k);
      const shot: BotShot = { vx: round(plan.dir.x * speed), vy: round(plan.dir.y * speed), spin: 0, side: 0, call: eight ? plan.pocket : null, place: st.ballInHand ? plan.cue : null };
      const score = rate(st, shot, bot, other);
      if (!best || score > best.score) best = { shot, score };
    }
  }

  if (!best || best.score < 50) {
    // nothing goes: roll softly into the nearest legal ball, so at least it isn't a foul
    const from = best?.shot.place ?? cue0 ?? spotNear(balls);
    const t = [...legal].sort((a, b) => Math.hypot(a.x - from.x, a.y - from.y) - Math.hypot(b.x - from.x, b.y - from.y))[0];
    if (t) {
      const d = Math.hypot(t.x - from.x, t.y - from.y) || 1;
      const speed = Math.min(MAX_SPEED, 1300 + d * 0.8);
      const safe: BotShot = { vx: round(((t.x - from.x) / d) * speed), vy: round(((t.y - from.y) / d) * speed), spin: 0, side: 0, call: eight ? nearestPocket(t) : null, place: st.ballInHand ? from : null };
      if (!best || rate(st, safe, bot, other) > best.score) best = { shot: safe, score: 0 };
    }
  }
  const shot = best?.shot ?? { vx: 0, vy: -1500, spin: 0, side: 0, call: eight ? 0 : null, place: st.ballInHand ? spotNear(balls) : null };

  // V's hand isn't perfect
  if (noise > 0) {
    const e = (rand() + rand() + rand() - 1.5) * noise * 1.4;
    const c = Math.cos(e), s = Math.sin(e);
    return { ...shot, vx: round(shot.vx * c - shot.vy * s), vy: round(shot.vx * s + shot.vy * c) };
  }
  return shot;
}

function rate(st: PoolState, shot: BotShot, bot: string, other: string): number {
  const start: Ball[] = st.balls.map((b) => (b.n === 0 && shot.place ? { n: 0, x: shot.place.x, y: shot.place.y } : { ...b }));
  const res = simulate(start, shot, { frames: false, maxSeconds: 12 });
  const j = judge(st, { shooter: bot, other, firstHit: res.firstHit, pocketed: res.pocketed, railAfterContact: res.railAfterContact, balls: res.balls, call: shot.call });
  if (j.winner === bot) return 1000;
  if (j.winner === other) return -1000;
  let s = 0;
  if (j.foul) s -= 200;
  if (j.next === bot) s += 100;
  s += res.pocketed.filter((p) => p.n !== 0 && p.n !== 8).length * 5;
  return s;
}

const segDist = (p: Vec, a: Vec, b: Vec) => {
  const sx = b.x - a.x, sy = b.y - a.y, l2 = sx * sx + sy * sy;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * sx + (p.y - a.y) * sy) / l2));
  return Math.hypot(p.x - (a.x + sx * t), p.y - (a.y + sy * t));
};
const nearestPocket = (b: Vec) => POCKETS.reduce((best, q, i) => (Math.hypot(q.x - b.x, q.y - b.y) < Math.hypot(POCKETS[best].x - b.x, POCKETS[best].y - b.y) ? i : best), 0);
function spotNear(balls: Ball[]): Vec {
  for (let k = 0; k < 60; k++) { const y = L * 0.75 - k * R; if (freeSpot(balls, W / 2, y, 0)) return { x: W / 2, y: round(y) }; }
  return { x: W / 2, y: L * 0.75 };
}
