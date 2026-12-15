import { describe, expect, it } from 'vitest';
import { FLEET, fireAt, randomFleet, shipCells, validFleet, type Ship } from './sea';

const fleet: Ship[] = [
  { r: 0, c: 0, len: 5, dir: 'h' },
  { r: 2, c: 0, len: 4, dir: 'v' },
  { r: 9, c: 7, len: 3, dir: 'h' },
  { r: 4, c: 5, len: 3, dir: 'v' },
  { r: 7, c: 2, len: 2, dir: 'h' },
];

describe('sea battle fleet', () => {
  it('lists the cells a ship covers', () => {
    expect(shipCells({ r: 1, c: 2, len: 3, dir: 'h' })).toEqual([12, 13, 14]);
    expect(shipCells({ r: 1, c: 2, len: 3, dir: 'v' })).toEqual([12, 22, 32]);
  });
  it('accepts the classic fleet of 5, 4, 3, 3 and 2', () => {
    expect(FLEET).toEqual([5, 4, 3, 3, 2]);
    expect(validFleet(fleet)).toBe(true);
  });
  it('rejects ships off the board, overlapping, or the wrong fleet', () => {
    expect(validFleet([...fleet.slice(0, 4), { r: 7, c: 9, len: 2, dir: 'h' }])).toBe(false);
    expect(validFleet([...fleet.slice(0, 4), { r: 0, c: 3, len: 2, dir: 'v' }])).toBe(false);
    expect(validFleet(fleet.slice(0, 4))).toBe(false);
    expect(validFleet([...fleet.slice(0, 4), { r: 7, c: 2, len: 3, dir: 'h' }])).toBe(false);
  });
  it('places a random fleet that is always legal', () => {
    let seed = 1;
    const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
    for (let i = 0; i < 200; i++) expect(validFleet(randomFleet(rand))).toBe(true);
  });
});

describe('sea battle shots', () => {
  it('misses water and hits a ship', () => {
    expect(fireAt(fleet, [], 88)).toEqual({ hit: false, sunk: null, won: false });
    expect(fireAt(fleet, [], 0)).toMatchObject({ hit: true, sunk: null, won: false });
  });
  it('sinks a ship once its last cell is hit and reveals it', () => {
    expect(fireAt(fleet, [72], 73)).toEqual({ hit: true, sunk: [72, 73], won: false });
  });
  it('wins when the last ship goes down', () => {
    const all = fleet.flatMap(shipCells);
    const last = all.pop()!;
    expect(fireAt(fleet, all, last).won).toBe(true);
  });
});
