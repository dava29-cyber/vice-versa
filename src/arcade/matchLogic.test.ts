import { describe, expect, it } from 'vitest';
import { answer, newDuel, seaFire, seaPlace } from './matchLogic';
import type { Ship } from './sea';

// Both fleets on rows: A's at rows 0-4, B's at rows 5-9, each starting at column 0.
const rows = (from: number): Ship[] => [5, 4, 3, 3, 2].map((len, i) => ({ r: from + i, c: 0, len, dir: 'h' as const }));
const A = 'a', B = 'b';

function battle() {
  const m = newDuel('sea', 'crew', A, B, []);
  const fleets: Record<string, Ship[]> = {};
  seaPlace(m, A, rows(0), fleets);
  answer(m, B, true);
  seaPlace(m, B, rows(5), fleets);
  return { m, fire: (who: string, cell: number) => seaFire(m, who, cell, fleets) };
}

describe('sea battle turns', () => {
  it('a miss passes the turn', () => {
    const { m, fire } = battle();
    expect(m.turn).toBe(A);
    expect(fire(A, 0).hit).toBe(false);
    expect(m.turn).toBe(B);
    expect(() => fire(A, 1)).toThrow(/not your turn/);
  });

  it('hit, hit, sunk, a hit on another ship, miss: then the partner fires', () => {
    const { m, fire } = battle();
    for (const c of [50, 51, 52, 53]) { expect(fire(A, c).hit).toBe(true); expect(m.turn).toBe(A); }
    expect(() => fire(B, 0)).toThrow(/not your turn/);
    expect(fire(A, 54).sunk).toEqual([50, 51, 52, 53, 54]);
    expect(m.turn).toBe(A);
    expect(fire(A, 60).hit).toBe(true);
    expect(m.turn).toBe(A);
    expect(fire(A, 99).hit).toBe(false);
    expect(m.turn).toBe(B);
  });

  it('sinking the whole fleet in one streak wins and ends the game', () => {
    const { m, fire } = battle();
    const cells = [50, 51, 52, 53, 54, 60, 61, 62, 63, 70, 71, 72, 80, 81, 82, 90, 91];
    cells.forEach((c) => fire(A, c));
    expect(m.status).toBe('done');
    expect(m.winner).toBe(A);
    expect(m.turn).toBeNull();
    expect(() => fire(B, 0)).toThrow();
  });
});
