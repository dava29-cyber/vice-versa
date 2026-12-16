import { describe, expect, it } from 'vitest';
import { judge, groupOf, type PoolState } from './poolRules';
import type { Ball } from './pool';

const D = 'david', A = 'aislinn';
const all = (inBalls: number[] = []): Ball[] => Array.from({ length: 16 }, (_, n) => ({ n, x: 100 + n * 60, y: 1000, ...(inBalls.includes(n) ? { in: true } : {}) }));
const base = (over: Partial<PoolState> = {}): PoolState => ({ balls: all(), groups: {}, open: true, broken: true, ballInHand: false, fouls: 0, ...over });
const shot = (over: Partial<Parameters<typeof judge>[1]> = {}) => ({
  shooter: D, other: A, firstHit: 3, pocketed: [] as { n: number; pocket: number }[], railAfterContact: true, balls: all(), call: null as number | null, ...over,
});

describe('8-ball rules', () => {
  it('knows the groups', () => {
    expect(groupOf(3)).toBe('solids');
    expect(groupOf(12)).toBe('stripes');
    expect(groupOf(8)).toBeNull();
  });
  it('a miss with no foul passes the turn', () => {
    const r = judge(base(), shot());
    expect(r.next).toBe(A);
    expect(r.foul).toBeNull();
    expect(r.state.ballInHand).toBe(false);
  });
  it('potting on an open table claims that group and keeps the turn', () => {
    const r = judge(base(), shot({ pocketed: [{ n: 3, pocket: 0 }], balls: all([3]) }));
    expect(r.state.groups).toEqual({ [D]: 'solids', [A]: 'stripes' });
    expect(r.state.open).toBe(false);
    expect(r.next).toBe(D);
  });
  it('scratching is a foul: ball in hand for the other player', () => {
    const r = judge(base(), shot({ pocketed: [{ n: 0, pocket: 1 }], balls: all([0]) }));
    expect(r.foul).toMatch(/scratch/i);
    expect(r.next).toBe(A);
    expect(r.state.ballInHand).toBe(true);
    expect(r.state.balls.find((b) => b.n === 0)!.in).toBeFalsy();
  });
  it('hitting nothing, or the other group first, is a foul', () => {
    expect(judge(base(), shot({ firstHit: null })).foul).toMatch(/missed/i);
    const g = base({ open: false, groups: { [D]: 'solids', [A]: 'stripes' } });
    expect(judge(g, shot({ firstHit: 12 })).foul).toMatch(/first/i);
    expect(judge(base(), shot({ firstHit: 8 })).foul).toMatch(/8/);
  });
  it('no ball to a cushion after contact is a foul', () => {
    expect(judge(base(), shot({ railAfterContact: false })).foul).toMatch(/cushion/i);
  });
  it('potting your own ball keeps the turn, potting only theirs passes it', () => {
    const g = base({ open: false, groups: { [D]: 'solids', [A]: 'stripes' } });
    expect(judge(g, shot({ pocketed: [{ n: 4, pocket: 2 }], balls: all([4]) })).next).toBe(D);
    expect(judge(g, shot({ pocketed: [{ n: 11, pocket: 2 }], balls: all([11]) })).next).toBe(A);
  });
  it('the 8 too early loses', () => {
    const r = judge(base({ open: false, groups: { [D]: 'solids', [A]: 'stripes' } }), shot({ pocketed: [{ n: 8, pocket: 3 }], balls: all([8]) }));
    expect(r.winner).toBe(A);
  });
  it('the 8 in the called pocket after clearing your group wins', () => {
    const cleared = all([1, 2, 3, 4, 5, 6, 7]);
    const g = base({ open: false, groups: { [D]: 'solids', [A]: 'stripes' }, balls: cleared });
    expect(judge(g, shot({ firstHit: 8, call: 3, pocketed: [{ n: 8, pocket: 3 }], balls: all([1, 2, 3, 4, 5, 6, 7, 8]) })).winner).toBe(D);
    expect(judge(g, shot({ firstHit: 8, call: 1, pocketed: [{ n: 8, pocket: 3 }], balls: all([1, 2, 3, 4, 5, 6, 7, 8]) })).winner).toBe(A);
    expect(judge(g, shot({ firstHit: 8, call: 3, pocketed: [{ n: 8, pocket: 3 }, { n: 0, pocket: 4 }], balls: all([0, 1, 2, 3, 4, 5, 6, 7, 8]) })).winner).toBe(A);
  });
  it('on the break the 8 comes back to its spot and the table stays open', () => {
    const r = judge(base({ broken: false }), shot({ pocketed: [{ n: 8, pocket: 0 }, { n: 2, pocket: 1 }], balls: all([8, 2]) }));
    expect(r.winner).toBeNull();
    expect(r.state.balls.find((b) => b.n === 8)!.in).toBeFalsy();
    expect(r.state.open).toBe(true);
    expect(r.state.broken).toBe(true);
    expect(r.next).toBe(D);
  });
});
