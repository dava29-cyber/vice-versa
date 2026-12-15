import { describe, expect, it } from 'vitest';
import { BASE, PERFECT, dropBlock, slidePos, speedAt, startTower } from './skyline';

describe('skyline: dropping a block', () => {
  const top = { x: 0, z: 0, w: BASE, d: BASE };
  it('cuts off the overhang and keeps what sits on the tower', () => {
    const r = dropBlock(top, 'x', 30);
    expect(r.placed).toEqual({ x: 30, z: 0, w: BASE - 30, d: BASE });
    expect(r.cut).toEqual({ x: BASE, z: 0, w: 30, d: BASE });
    expect(r.perfect).toBe(false);
  });
  it('cuts the other side when the block stops short', () => {
    const r = dropBlock(top, 'z', -25);
    expect(r.placed).toEqual({ x: 0, z: 0, w: BASE, d: BASE - 25 });
    expect(r.cut).toEqual({ x: 0, z: -25, w: BASE, d: 25 });
  });
  it('a near-perfect drop snaps on top and keeps the full size', () => {
    const r = dropBlock(top, 'x', PERFECT * 0.9);
    expect(r.perfect).toBe(true);
    expect(r.placed).toEqual(top);
    expect(r.cut).toBeNull();
  });
  it('a block that misses the tower completely falls', () => {
    const r = dropBlock(top, 'x', BASE + 1);
    expect(r.placed).toBeNull();
    expect(r.cut).toEqual({ x: BASE + 1, z: 0, w: BASE, d: BASE });
  });
  it('each new block inherits what was left of the one below', () => {
    const a = dropBlock(top, 'x', 20).placed!;
    const b = dropBlock(a, 'z', 10).placed!;
    expect(b).toEqual({ x: 20, z: 10, w: BASE - 20, d: BASE - 10 });
  });
});

describe('skyline: motion', () => {
  it('starts with a single foundation', () => {
    expect(startTower()).toEqual([{ x: 0, z: 0, w: BASE, d: BASE }]);
  });
  it('slides back and forth across the tower, starting off to one side', () => {
    const v = speedAt(1);
    const span = 1.5 * BASE;
    expect(slidePos(0, 1)).toBeCloseTo(-span);
    expect(slidePos(span / v, 1)).toBeCloseTo(0);
    expect(slidePos((2 * span) / v, 1)).toBeCloseTo(span);
    expect(slidePos((3 * span) / v, 1)).toBeCloseTo(0);
  });
  it('gets faster as the tower grows, up to a limit', () => {
    expect(speedAt(20)).toBeGreaterThan(speedAt(1));
    expect(speedAt(500)).toBe(speedAt(1000));
  });
});
