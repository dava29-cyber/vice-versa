import { describe, expect, it } from 'vitest';
import { startTower, sideFor, slidePos } from './skyline';
import { poolPick, seaPick, skylinePick } from './vbot';
import { fireAt, randomFleet, shipCells, type SeaShot } from './sea';
import { HEAD_Y, R, W, freeSpot, rackBalls, simulate, type Ball } from './pool';
import { judge, startPool, type PoolState } from './poolRules';

const seeded = (s: number) => () => ((s = (s * 16807) % 2147483647) / 2147483647);

describe('V at Sea Battle', () => {
  it('never fires at the same square twice and stays on the board', () => {
    const shots: SeaShot[] = [];
    for (let i = 0; i < 100; i++) {
      const c = seaPick(shots, [], seeded(5));
      expect(c).toBeGreaterThanOrEqual(0);
      expect(c).toBeLessThan(100);
      expect(shots.some((s) => s.c === c)).toBe(false);
      shots.push({ c, hit: false });
    }
  });
  it('after a hit it goes after the same ship next door', () => {
    const c = seaPick([{ c: 44, hit: true }], [], seeded(2));
    expect([34, 43, 45, 54]).toContain(c);
  });
  it('sinks a whole fleet in a sensible number of shots', () => {
    let total = 0;
    for (let g = 1; g <= 12; g++) {
      const rand = seeded(g * 31);
      const fleet = randomFleet(rand);
      const shots: SeaShot[] = []; const sunk: number[][] = [];
      for (let i = 0; i < 100; i++) {
        const c = seaPick(shots, sunk, rand);
        const r = fireAt(fleet, shots.map((s) => s.c), c);
        shots.push({ c, hit: r.hit, sunk: !!r.sunk });
        if (r.sunk) sunk.push(r.sunk);
        if (r.won) break;
      }
      expect(sunk.flat().length).toBe(17);
      expect(shipCells(fleet[0]).every((x) => shots.some((s) => s.c === x))).toBe(true);
      total += shots.length;
    }
    expect(total / 12).toBeLessThan(70);
  });
});

describe('V at 8-Ball', () => {
  const table = (balls: Ball[], extra: Partial<PoolState> = {}): PoolState => ({ ...startPool(balls), broken: true, ...extra });
  it('pots an easy ball when it aims without a shaky hand', () => {
    const st = table([{ n: 0, x: 300, y: 500 }, { n: 3, x: 180, y: 180 }, { n: 12, x: 900, y: 2000 }]);
    const shot = poolPick(st, 'v', 'me', seeded(4), { noise: 0 });
    const res = simulate(st.balls, shot, { frames: false });
    expect(res.pocketed.map((p) => p.n)).toContain(3);
    const j = judge(st, { shooter: 'v', other: 'me', firstHit: res.firstHit, pocketed: res.pocketed, railAfterContact: res.railAfterContact, balls: res.balls, call: shot.call });
    expect(j.foul).toBeNull();
    expect(j.next).toBe('v');
  });
  it('with ball in hand puts the cue ball on a free spot', () => {
    const st = table([{ n: 0, x: 0, y: 0, in: true }, { n: 5, x: 600, y: 1200 }, { n: 8, x: 300, y: 700 }], { ballInHand: true, open: false, groups: { v: 'solids', me: 'stripes' } });
    const shot = poolPick(st, 'v', 'me', seeded(9), { noise: 0 });
    expect(shot.place).not.toBeNull();
    expect(freeSpot(st.balls, shot.place!.x, shot.place!.y, 0)).toBe(true);
  });
  it('on the 8 it calls a pocket', () => {
    const st = table([{ n: 0, x: 600, y: 1800 }, { n: 8, x: 600, y: 900 }], { open: false, groups: { v: 'solids', me: 'stripes' } });
    const shot = poolPick(st, 'v', 'me', seeded(1), { noise: 0 });
    expect(shot.call).not.toBeNull();
  });
  it('breaks hard at the rack', () => {
    const st = startPool(rackBalls(seeded(3)));
    const shot = poolPick(st, 'v', 'me', seeded(3));
    expect(Math.hypot(shot.vx, shot.vy)).toBeGreaterThan(4500);
    expect(st.balls[0].y).toBe(HEAD_Y);
    expect(W).toBeGreaterThan(R);
  });
});

describe('V at Skyline', () => {
  it('replays a real slide, stacks on the shared tower and keeps a perfect streak', () => {
    const floors = startTower();
    const { move, state, missed } = skylinePick({ floors, perfects: 2 }, 'V', () => 0.5);
    expect(move.by).toBe('V');
    expect(move.offset).toBeCloseTo(sideFor(1) * slidePos(move.t, 1), 2);
    expect(missed).toBe(false);
    expect(state.perfects).toBe(3);
    expect(state.floors).toHaveLength(2);
    expect(floors).toHaveLength(1);
  });

  it('can miss on the z axis and never adds a missed floor', () => {
    const floors = [...startTower(), { x: 0, z: 0, w: 100, d: 6 }];
    const timing = [0.95, 0.05];
    const result = skylinePick({ floors, perfects: 1 }, 'V', () => timing.shift()!);
    expect(result.missed).toBe(true);
    expect(result.state).toEqual({ floors, perfects: 0 });
  });
});
