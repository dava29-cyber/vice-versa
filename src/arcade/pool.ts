/**
 * 8-Ball physics. A 9-foot table in millimetres, long side running down the screen: x across (0…W), y along (0…L).
 * The simulation uses only + − × ÷ and √ on a fixed time step, so both phones get the same result from the same shot.
 */
export const W = 1270;
export const L = 2540;
export const R = 28.575; // ball radius
export const HEAD_Y = L * 0.75; // the cue ball starts behind this line
export const FOOT_Y = L * 0.25; // the rack's apex

const DT = 1 / 1000;
// The cloth: a struck ball first slides (high friction) until its spin matches its speed, then rolls (low friction).
const SLIDE = 0.2 * 9810; // sliding friction, mm/s² (μ ≈ 0.2)
const ROLL = 150; // rolling resistance, mm/s²
const DRAG = 0.1; // speed-proportional loss (air, cloth nap), 1/s
const SPIN_DECAY = 900; // side spin dies down against the cloth, mm/s²
const TIP = 1.25; // a full-offset tip hit (half a radius) gives spin of 1.25× the ball's speed
const BALL_E = 0.94;
const RAIL_E = 0.72;
const RAIL_TANGENT = 0.94; // how much running speed the cushion keeps
const ENGLISH = 0.22; // how strongly side spin bends the bounce
const STOP = 6;
export const MAX_SPEED = 8000; // a strong break, about 18 mph

export interface Ball { n: number; x: number; y: number; in?: boolean }
export interface Vec { x: number; y: number }

// ─── the table: cushions with gaps at the pockets, and jaws leading into them ───

export interface Pocket { x: number; y: number; r: number }
const CG = 2.15 * R; // corner mouth, measured along each rail
const SG = 1.85 * R; // half the side mouth
export const POCKETS: Pocket[] = [
  { x: -0.55 * R, y: -0.55 * R, r: 1.55 * R }, { x: W + 0.55 * R, y: -0.55 * R, r: 1.55 * R },
  { x: -1.05 * R, y: L / 2, r: 1.5 * R }, { x: W + 1.05 * R, y: L / 2, r: 1.5 * R },
  { x: -0.55 * R, y: L + 0.55 * R, r: 1.55 * R }, { x: W + 0.55 * R, y: L + 0.55 * R, r: 1.55 * R },
];
export const POCKET_NAMES = ['top left', 'top right', 'left side', 'right side', 'bottom left', 'bottom right'];

type Seg = [number, number, number, number];
const J = 1.3 * R;
export const CUSHIONS: Seg[] = [
  // top and bottom rails
  [CG, 0, W - CG, 0], [CG, L, W - CG, L],
  // left and right rails, each in two halves around the side pocket
  [0, CG, 0, L / 2 - SG], [0, L / 2 + SG, 0, L - CG],
  [W, CG, W, L / 2 - SG], [W, L / 2 + SG, W, L - CG],
  // corner jaws
  [CG, 0, CG - J, -J], [0, CG, -J, CG - J], [W - CG, 0, W - CG + J, -J], [W, CG, W + J, CG - J],
  [CG, L, CG - J, L + J], [0, L - CG, -J, L - CG + J], [W - CG, L, W - CG + J, L + J], [W, L - CG, W + J, L - CG + J],
  // side jaws
  [0, L / 2 - SG, -J, L / 2 - SG + 0.35 * R], [0, L / 2 + SG, -J, L / 2 + SG - 0.35 * R],
  [W, L / 2 - SG, W + J, L / 2 - SG + 0.35 * R], [W, L / 2 + SG, W + J, L / 2 + SG - 0.35 * R],
];

// ─── the rack ───

const SOLIDS = [1, 2, 3, 4, 5, 6, 7];
const STRIPES = [9, 10, 11, 12, 13, 14, 15];

/** A legal rack: 8 in the middle, one solid and one stripe in the back corners, the rest shuffled. */
export function rackBalls(rand: () => number): Ball[] {
  const shuffle = <T,>(a: T[]) => { const b = [...a]; for (let i = b.length - 1; i > 0; i--) { const j = Math.floor(rand() * (i + 1)); [b[i], b[j]] = [b[j], b[i]]; } return b; };
  const s = shuffle(SOLIDS), t = shuffle(STRIPES);
  const cornerSolidLeft = rand() < 0.5;
  const left = cornerSolidLeft ? s.pop()! : t.pop()!;
  const right = cornerSolidLeft ? t.pop()! : s.pop()!;
  const rest = shuffle([...s, ...t]);
  const order: number[] = [];
  // rows from the apex: 1, 2, 3 (8 in the middle), 4, 5 (corners fixed)
  const rows = [1, 2, 3, 4, 5];
  rows.forEach((n, row) => {
    for (let i = 0; i < n; i++) {
      if (row === 2 && i === 1) order.push(8);
      else if (row === 4 && i === 0) order.push(left);
      else if (row === 4 && i === 4) order.push(right);
      else order.push(rest.pop()!);
    }
  });
  const out: Ball[] = [{ n: 0, x: W / 2, y: HEAD_Y }];
  let k = 0;
  const dy = R * 2 * 0.8661 + 0.4;
  rows.forEach((n, row) => {
    for (let i = 0; i < n; i++) {
      // a real rack is never perfect: tiny uneven gaps are what make the balls scatter on the break
      out.push({ n: order[k++], x: round(W / 2 + (i - (n - 1) / 2) * (2 * R + 0.4) + rand() * 0.15), y: round(FOOT_Y - row * dy - rand() * 0.2) });
    }
  });
  return out.sort((a, b) => a.n - b.n);
}

export const round = (v: number) => Math.round(v * 100) / 100;

// ─── a shot ───

/** spin: follow (+1) to draw (−1); side: right english (+1) to left (−1). */
export interface ShotInput { vx: number; vy: number; spin: number; side?: number }
export interface ShotEvent { t: number; kind: 'clack' | 'cushion' | 'pocket'; v: number; n?: number }
export interface ShotResult {
  balls: Ball[];
  /** Positions every 1/60 s, for playback: [n, x, y] per ball on the table. */
  frames: Float32Array[];
  events: ShotEvent[];
  /** The first ball the cue ball touched (null: it touched nothing). */
  firstHit: number | null;
  /** Balls that dropped, in order, with the pocket each went into. */
  pocketed: { n: number; pocket: number }[];
  /** Did any ball reach a cushion after the cue ball first touched a ball? */
  railAfterContact: boolean;
  /** Did the cue ball touch a cushion before its first contact (for the break count, not a rule here). */
  duration: number;
  /** With opts.trace: the cue ball's velocity at each 1/60 s and whether it has started rolling. */
  trace?: { vx: number; vy: number; rolling: boolean }[];
}

/** A ball in motion. (wx, wy) is its roll: the speed it would have if it were rolling without slipping;
 *  a centre hit starts it at 0 (pure slide), follow ahead of the speed, draw behind it. wz is side spin. */
interface Body { n: number; x: number; y: number; vx: number; vy: number; wx: number; wy: number; wz: number; on: boolean }

/** Run a shot to rest. Pure: same balls and shot, same result. */
export function simulate(start: Ball[], shot: ShotInput, opts: { maxSeconds?: number; frames?: boolean; trace?: boolean } = {}): ShotResult {
  const bodies: Body[] = start.filter((b) => !b.in).map((b) => ({ n: b.n, x: b.x, y: b.y, vx: 0, vy: 0, wx: 0, wy: 0, wz: 0, on: true }));
  const cue = bodies.find((b) => b.n === 0);
  const speed = Math.sqrt(shot.vx * shot.vx + shot.vy * shot.vy);
  const scale = speed > MAX_SPEED ? MAX_SPEED / speed : 1;
  const clamp = (v: number) => (v > 1 ? 1 : v < -1 ? -1 : v || 0);
  if (cue) {
    cue.vx = shot.vx * scale; cue.vy = shot.vy * scale;
    const top = clamp(shot.spin) * TIP, side = clamp(shot.side ?? 0) * TIP;
    cue.wx = cue.vx * top; cue.wy = cue.vy * top;
    cue.wz = speed * scale * side;
  }
  const trace: { vx: number; vy: number; rolling: boolean }[] = [];

  const events: ShotEvent[] = [];
  const pocketed: { n: number; pocket: number }[] = [];
  const frames: Float32Array[] = [];
  let firstHit: number | null = null;
  let railAfter = false;
  const maxSteps = Math.round((opts.maxSeconds ?? 25) / DT);
  const wantFrames = opts.frames !== false;
  const perFrame = Math.round(1 / 60 / DT);
  let step = 0;

  const snap = () => {
    const f = new Float32Array(bodies.length * 3);
    let i = 0;
    for (const b of bodies) { if (!b.on) continue; f[i++] = b.n; f[i++] = b.x; f[i++] = b.y; }
    frames.push(f.slice(0, i));
  };
  if (wantFrames) snap();

  for (; step < maxSteps; step++) {
    let moving = false;
    // move, slide, roll and slow down
    for (const b of bodies) {
      if (!b.on) continue;
      const sx = b.vx - b.wx, sy = b.vy - b.wy;
      const slip = Math.sqrt(sx * sx + sy * sy);
      if (slip > 1) {
        // the cloth pulls the speed and the roll towards each other; the roll changes 2.5× as fast (a solid ball)
        const dv = SLIDE * DT;
        if (dv * 3.5 >= slip) {
          b.vx -= sx / 3.5; b.vy -= sy / 3.5;
          b.wx = b.vx; b.wy = b.vy;
        } else {
          const ux = sx / slip, uy = sy / slip;
          b.vx -= ux * dv; b.vy -= uy * dv;
          b.wx += ux * dv * 2.5; b.wy += uy * dv * 2.5;
        }
      } else {
        b.wx = b.vx; b.wy = b.vy;
      }
      const v = Math.sqrt(b.vx * b.vx + b.vy * b.vy);
      if (b.wz !== 0) {
        const d = SPIN_DECAY * DT;
        b.wz = b.wz > d ? b.wz - d : b.wz < -d ? b.wz + d : 0;
      }
      if (v === 0) continue;
      const rolling = slip <= 1;
      if (rolling) {
        const nv = v - (ROLL + DRAG * v) * DT;
        if (nv <= STOP) { b.vx = 0; b.vy = 0; b.wx = 0; b.wy = 0; b.wz = 0; continue; }
        const k = nv / v;
        b.vx *= k; b.vy *= k; b.wx = b.vx; b.wy = b.vy;
      } else {
        const k = 1 - DRAG * DT;
        b.vx *= k; b.vy *= k;
      }
      b.x += b.vx * DT; b.y += b.vy * DT;
      moving = true;
    }
    // balls on balls: touching balls (a rack) pass a hit straight through, so resolve the contacts a few times
    for (let pass = 0; pass < 6; pass++) {
      let hit = false;
      // alternate the order each pass so no ball number gets the hit first every time
      const nb = bodies.length;
      for (let ii = 0; ii < nb; ii++) {
        const i = pass % 2 ? nb - 1 - ii : ii;
        const a = bodies[i];
        if (!a.on) continue;
        for (let jj = ii + 1; jj < nb; jj++) {
          const b = bodies[pass % 2 ? nb - 1 - jj : jj];
          if (!b.on) continue;
          const dx = b.x - a.x, dy = b.y - a.y;
          const d2 = dx * dx + dy * dy;
          if (d2 >= 4 * R * R || d2 === 0) continue;
          const d = Math.sqrt(d2);
          const nx = dx / d, ny = dy / d;
          const rel = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
          // push apart
          const over = (2 * R - d) / 2;
          a.x -= nx * over; a.y -= ny * over; b.x += nx * over; b.y += ny * over;
          if (rel <= 0) continue;
          hit = true;
          const jmp = ((1 + BALL_E) / 2) * rel;
          a.vx -= jmp * nx; a.vy -= jmp * ny; b.vx += jmp * nx; b.vy += jmp * ny;
          // only the speed along the line of centres passes on: each ball keeps its own spin, which is what
          // makes a centre hit stop, follow carry on and draw come back once the cloth takes over
          if (firstHit === null && (a.n === 0 || b.n === 0)) firstHit = a.n === 0 ? b.n : a.n;
          events.push({ t: step * DT, kind: 'clack', v: rel, n: a.n === 0 || b.n === 0 ? 0 : a.n });
        }
      }
      if (!hit) break;
    }
    // cushions and jaws
    for (const b of bodies) {
      if (!b.on) continue;
      for (const [x1, y1, x2, y2] of CUSHIONS) {
        const sx = x2 - x1, sy = y2 - y1;
        const len2 = sx * sx + sy * sy;
        let u = ((b.x - x1) * sx + (b.y - y1) * sy) / len2;
        u = u < 0 ? 0 : u > 1 ? 1 : u;
        const px = x1 + sx * u, py = y1 + sy * u;
        const dx = b.x - px, dy = b.y - py;
        const d2 = dx * dx + dy * dy;
        if (d2 >= R * R || d2 === 0) continue;
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d;
        b.x = px + nx * R; b.y = py + ny * R;
        const vn = b.vx * nx + b.vy * ny;
        if (vn >= 0) continue;
        const tx = b.vx - vn * nx, ty = b.vy - vn * ny;
        b.vx = tx * RAIL_TANGENT - vn * RAIL_E * nx;
        b.vy = ty * RAIL_TANGENT - vn * RAIL_E * ny;
        // side spin grips the cushion and throws the ball along it (running or reverse english)
        if (b.wz !== 0) {
          b.vx += -ny * b.wz * ENGLISH; b.vy += nx * b.wz * ENGLISH;
          b.wz *= 0.55;
        }
        // the cushion's nose kills most of the roll into it and turns a little of it back
        const wn = b.wx * nx + b.wy * ny;
        b.wx -= wn * 1.4 * nx; b.wy -= wn * 1.4 * ny;
        if (firstHit !== null) railAfter = true;
        if (-vn > 40) events.push({ t: step * DT, kind: 'cushion', v: -vn, n: b.n });
      }
    }
    // pockets
    for (const b of bodies) {
      if (!b.on) continue;
      for (let p = 0; p < POCKETS.length; p++) {
        const q = POCKETS[p];
        const dx = b.x - q.x, dy = b.y - q.y;
        if (dx * dx + dy * dy < q.r * q.r) {
          b.on = false; b.vx = 0; b.vy = 0;
          pocketed.push({ n: b.n, pocket: p });
          events.push({ t: step * DT, kind: 'pocket', v: 1, n: b.n });
          break;
        }
      }
      // anything that somehow left the table drops in the nearest pocket
      if (b.on && (b.x < -2 * R || b.x > W + 2 * R || b.y < -2 * R || b.y > L + 2 * R)) {
        let best = 0, bd = Infinity;
        POCKETS.forEach((q, i) => { const d = (b.x - q.x) ** 2 + (b.y - q.y) ** 2; if (d < bd) { bd = d; best = i; } });
        b.on = false;
        pocketed.push({ n: b.n, pocket: best });
        events.push({ t: step * DT, kind: 'pocket', v: 1, n: b.n });
      }
    }
    if (wantFrames && step % perFrame === 0) snap();
    if (opts.trace && cue && step % perFrame === 0) {
      const sx = cue.vx - cue.wx, sy = cue.vy - cue.wy;
      trace.push({ vx: cue.vx, vy: cue.vy, rolling: sx * sx + sy * sy <= 1 && (cue.vx !== 0 || cue.vy !== 0) });
    }
    if (!moving && step > 2) break;
  }
  if (wantFrames) snap();

  const gone = new Set(pocketed.map((p) => p.n));
  const balls: Ball[] = start.map((b) => {
    if (b.in) return { ...b };
    const body = bodies.find((x) => x.n === b.n)!;
    return gone.has(b.n) ? { n: b.n, x: round(body.x), y: round(body.y), in: true } : { n: b.n, x: round(body.x), y: round(body.y) };
  });
  return { balls, frames, events, firstHit, pocketed, railAfterContact: railAfter || pocketed.length > 0, duration: step * DT, ...(opts.trace ? { trace } : {}) };
}

// ─── placing the cue ball ───

export function freeSpot(balls: Ball[], x: number, y: number, ignore = 0): boolean {
  if (x < R || x > W - R || y < R || y > L - R) return false;
  return balls.every((b) => b.in || b.n === ignore || (b.x - x) ** 2 + (b.y - y) ** 2 >= (2 * R + 1) ** 2);
}

/** Where to put a ball back (the cue ball after a scratch, the 8 after the break): its spot, or the nearest free place above it. */
export function spotFor(balls: Ball[], x: number, y: number, ignore: number): Vec {
  for (let k = 0; k < 200; k++) {
    const yy = y - k * (R * 0.5);
    if (freeSpot(balls, x, yy, ignore)) return { x, y: round(yy) };
    const yy2 = y + k * (R * 0.5);
    if (yy2 < L - R && freeSpot(balls, x, yy2, ignore)) return { x, y: round(yy2) };
  }
  return { x, y };
}

// ─── aiming help ───

/** Where the cue ball would first touch something along `dir`: the object ball, or a cushion. */
export function aimLine(balls: Ball[], from: Vec, dir: Vec): { hit: number | null; at: Vec; ghost: Vec; objDir: Vec | null; cueDir: Vec | null } {
  let best = Infinity, hit: number | null = null;
  for (const b of balls) {
    if (b.in || b.n === 0) continue;
    const fx = b.x - from.x, fy = b.y - from.y;
    const t = fx * dir.x + fy * dir.y;
    if (t <= 0) continue;
    const perp2 = fx * fx + fy * fy - t * t;
    if (perp2 > 4 * R * R) continue;
    const back = Math.sqrt(4 * R * R - perp2);
    const d = t - back;
    if (d < best) { best = d; hit = b.n; }
  }
  // cushion along the way (the inner rectangle)
  const tx = dir.x > 0 ? (W - R - from.x) / dir.x : dir.x < 0 ? (R - from.x) / dir.x : Infinity;
  const ty = dir.y > 0 ? (L - R - from.y) / dir.y : dir.y < 0 ? (R - from.y) / dir.y : Infinity;
  const wall = Math.max(0, Math.min(tx, ty));
  if (hit === null || best > wall) {
    const at = { x: from.x + dir.x * wall, y: from.y + dir.y * wall };
    return { hit: null, at, ghost: at, objDir: null, cueDir: null };
  }
  const ghost = { x: from.x + dir.x * best, y: from.y + dir.y * best };
  const ob = balls.find((b) => b.n === hit)!;
  const nx = (ob.x - ghost.x) / (2 * R), ny = (ob.y - ghost.y) / (2 * R);
  // the cue ball leaves along the tangent line
  const dot = dir.x * nx + dir.y * ny;
  const cx = dir.x - dot * nx, cy = dir.y - dot * ny;
  const cl = Math.sqrt(cx * cx + cy * cy);
  return { hit, at: ghost, ghost, objDir: { x: nx, y: ny }, cueDir: cl > 0.05 ? { x: cx / cl, y: cy / cl } : null };
}
