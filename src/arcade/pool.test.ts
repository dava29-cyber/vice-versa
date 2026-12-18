import { describe, expect, it } from 'vitest';
import { L, MAX_SPEED, POCKETS, R, W, aimLine, freeSpot, rackBalls, simulate, type Ball } from './pool';

const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

describe('pool rack', () => {
  const balls = rackBalls(seeded(7));
  it('has the cue ball and fifteen object balls, none overlapping', () => {
    expect(balls.map((b) => b.n)).toEqual([...Array(16).keys()]);
    for (const a of balls) for (const b of balls) if (a !== b) expect(Math.hypot(a.x - b.x, a.y - b.y)).toBeGreaterThanOrEqual(2 * R);
  });
  it('puts the 8 in the middle of the third row and a solid and a stripe in the back corners', () => {
    const objs = balls.filter((b) => b.n);
    // rows to the nearest centimetre: a real rack is a hair uneven
    const row = (b: { y: number }) => Math.round(b.y / 10);
    const rows = [...new Set(objs.map(row))].sort((a, b) => b - a);
    const row3 = objs.filter((b) => row(b) === rows[2]).sort((a, b) => a.x - b.x);
    expect(row3[1].n).toBe(8);
    const back = objs.filter((b) => row(b) === rows[4]).sort((a, b) => a.x - b.x);
    const kinds = [back[0].n < 8, back[4].n < 8];
    expect(kinds[0]).not.toBe(kinds[1]);
  });
});

describe('pool physics', () => {
  it('a stun shot: hit in the centre from close, the cue ball stops dead and the object ball rolls on', () => {
    const balls: Ball[] = [{ n: 0, x: W / 2, y: 1520 }, { n: 1, x: W / 2, y: 1400 }];
    const r = simulate(balls, { vx: 0, vy: -2000, spin: 0 });
    expect(r.firstHit).toBe(1);
    const cue = r.balls.find((b) => b.n === 0)!, one = r.balls.find((b) => b.n === 1)!;
    expect(Math.abs(cue.y - (1400 + 2 * R))).toBeLessThan(40);
    expect(r.events.some((e) => e.kind === 'cushion' && e.n === 1)).toBe(true);
    expect(one.y).not.toBe(1400);
  });
  it('a centre hit from far away picks up natural roll and follows through', () => {
    const balls: Ball[] = [{ n: 0, x: W / 2, y: 2300 }, { n: 1, x: W / 2, y: 1000 }];
    const cue = simulate(balls, { vx: 0, vy: -2000, spin: 0 }).balls[0];
    expect(cue.y).toBeLessThan(1000 + 2 * R - 100);
  });
  it('a struck ball slides first, then rolls at five sevenths of its speed', () => {
    const r = simulate([{ n: 0, x: W / 2, y: 2400 }], { vx: 0, vy: -1400, spin: 0 }, { trace: true });
    const v = r.trace!.map((t) => -t.vy);
    const rolling = r.trace!.findIndex((t) => t.rolling);
    expect(rolling).toBeGreaterThan(0);
    expect(v[rolling]).toBeGreaterThan(1400 * 5 / 7 - 60);
    expect(v[rolling]).toBeLessThan(1400 * 5 / 7 + 10);
  });
  it('side spin bends the bounce off a cushion: left and right english go opposite ways', () => {
    const shot = (side: number) => simulate([{ n: 0, x: W / 2, y: 900 }], { vx: 0, vy: -1800, spin: 0, side }).balls[0].x;
    const left = shot(-1), none = shot(0), right = shot(1);
    expect(Math.abs(none - W / 2)).toBeLessThan(2);
    expect(Math.sign(left - W / 2)).toBe(-Math.sign(right - W / 2));
    expect(Math.abs(right - W / 2)).toBeGreaterThan(80);
  });
  it('bounces off a cushion and comes back', () => {
    const r = simulate([{ n: 0, x: W / 2, y: 600 }], { vx: 0, vy: -1500, spin: 0 });
    expect(r.events.some((e) => e.kind === 'cushion')).toBe(true);
    expect(r.balls[0].y).toBeGreaterThan(R + 5);
  });
  it('drops a ball sent at a corner pocket', () => {
    const r = simulate([{ n: 0, x: 300, y: 300 }, { n: 3, x: 200, y: 200 }], { vx: -1500, vy: -1500, spin: 0 });
    expect(r.pocketed).toEqual([{ n: 3, pocket: 0 }]);
    expect(r.balls.find((b) => b.n === 3)!.in).toBe(true);
  });
  it('drops a ball rolled straight across into a side pocket', () => {
    const r = simulate([{ n: 0, x: 600, y: L / 2 + 30 }], { vx: -2000, vy: 0, spin: 0 });
    expect(r.pocketed[0]).toEqual({ n: 0, pocket: 2 });
  });
  it('draw brings the cue ball back, follow carries it on', () => {
    const balls: Ball[] = [{ n: 0, x: W / 2, y: 1800 }, { n: 1, x: W / 2, y: 1500 }];
    const draw = simulate(balls, { vx: 0, vy: -2500, spin: -1 }).balls[0].y;
    const follow = simulate(balls, { vx: 0, vy: -2500, spin: 1 }).balls[0].y;
    expect(draw).toBeGreaterThan(1500 + 2 * R + 50);
    expect(follow).toBeLessThan(1500);
  });
  it('a full break spreads the rack: on average most balls leave the spot', () => {
    let still = 0;
    const seeds = [3, 11, 17, 23, 29, 31];
    for (const seed of seeds) {
      const balls = rackBalls(seeded(seed));
      const r = simulate(balls, { vx: 10, vy: -MAX_SPEED, spin: 0 }, { frames: false });
      still += r.balls.filter((b) => b.n && !b.in && Math.hypot(b.x - balls.find((x) => x.n === b.n)!.x, b.y - balls.find((x) => x.n === b.n)!.y) < 100).length;
    }
    expect(still / seeds.length).toBeLessThan(5);
  });
  it('is deterministic', () => {
    const balls = rackBalls(seeded(3));
    const a = simulate(balls, { vx: 37.5, vy: -5600, spin: 0 }, { frames: false });
    const b = simulate(balls, { vx: 37.5, vy: -5600, spin: 0 }, { frames: false });
    expect(a.balls).toEqual(b.balls);
    expect(a.pocketed).toEqual(b.pocketed);
  });
  it('a ball sliding along a rail past the side pocket does not fall off the table', () => {
    const r = simulate([{ n: 0, x: R + 2, y: L / 2 + 500 }], { vx: 0, vy: -2500, spin: 0 });
    const b = r.balls[0];
    expect(b.in ? true : b.x >= 0 && b.x <= W).toBe(true);
  });
  it('a full-power break settles in reasonable time and keeps every ball on the table or in a pocket', () => {
    const r = simulate(rackBalls(seeded(11)), { vx: 10, vy: -6000, spin: 0 }, { frames: false });
    expect(r.duration).toBeLessThan(20);
    for (const b of r.balls) if (!b.in) expect(b.x > 0 && b.x < W && b.y > 0 && b.y < L).toBe(true);
    expect(POCKETS).toHaveLength(6);
  });
});

describe('aiming', () => {
  it('finds the ghost ball where the cue ball will touch', () => {
    const a = aimLine([{ n: 0, x: 600, y: 1800 }, { n: 5, x: 600, y: 1000 }], { x: 600, y: 1800 }, { x: 0, y: -1 });
    expect(a.hit).toBe(5);
    expect(a.ghost.y).toBeCloseTo(1000 + 2 * R);
  });
  it('knows a free spot for ball in hand', () => {
    const balls: Ball[] = [{ n: 0, x: 600, y: 1800 }, { n: 5, x: 600, y: 1000 }];
    expect(freeSpot(balls, 600, 1010)).toBe(false);
    expect(freeSpot(balls, 300, 1010)).toBe(true);
    expect(freeSpot(balls, 5, 1010)).toBe(false);
  });
});
