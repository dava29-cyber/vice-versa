import { tr } from '../i18n';
/** Sea Battle: the classic pencil-and-paper naval game on a 10×10 grid. Cells are numbered r*10+c. */
export const SIZE = 10;
export const FLEET = [5, 4, 3, 3, 2];
/** Ship names in the active language, longest first (FLEET order). */
export const shipNames = (): string[] => [...tr().arcade.sea.ships];

export interface Ship { r: number; c: number; len: number; dir: 'h' | 'v' }
export interface SeaShot { c: number; hit: boolean; sunk?: boolean }

/** What both phones see. Ships stay on the server until they sink. */
export interface SeaState {
  /** Players whose fleet is in the water. */
  ready: string[];
  /** Shots fired, by shooter. */
  shots: Record<string, SeaShot[]>;
  /** Enemy ships each shooter has sunk, as cells. */
  sunk: Record<string, number[][]>;
}
export interface SeaMove { by: string; c: number; hit: boolean; sunk: number[] | null }

export const emptySea = (): SeaState => ({ ready: [], shots: {}, sunk: {} });

export function shipCells(s: Ship): number[] {
  return Array.from({ length: s.len }, (_, i) => (s.dir === 'h' ? s.r * SIZE + s.c + i : (s.r + i) * SIZE + s.c));
}

export function fits(s: Ship): boolean {
  return s.r >= 0 && s.c >= 0 && (s.dir === 'h' ? s.c + s.len <= SIZE && s.r < SIZE : s.r + s.len <= SIZE && s.c < SIZE);
}

/** The five ships of the classic fleet, on the board, not overlapping (touching is fine). */
export function validFleet(ships: Ship[]): boolean {
  if (ships.length !== FLEET.length) return false;
  const lens = ships.map((s) => s.len).sort((a, b) => b - a);
  if (lens.join() !== FLEET.join()) return false;
  const used = new Set<number>();
  for (const s of ships) {
    if (!Number.isInteger(s.r) || !Number.isInteger(s.c) || (s.dir !== 'h' && s.dir !== 'v') || !fits(s)) return false;
    for (const c of shipCells(s)) { if (used.has(c)) return false; used.add(c); }
  }
  return true;
}

/** Can `s` go here without overlapping `others`? */
export function canPlace(s: Ship, others: Ship[]): boolean {
  if (!fits(s)) return false;
  const used = new Set(others.flatMap(shipCells));
  return shipCells(s).every((c) => !used.has(c));
}

export function randomFleet(rand: () => number = Math.random): Ship[] {
  for (;;) {
    const out: Ship[] = [];
    let ok = true;
    for (const len of FLEET) {
      let placed = false;
      for (let tries = 0; tries < 200 && !placed; tries++) {
        const dir = rand() < 0.5 ? 'h' : 'v';
        const s: Ship = { len, dir, r: Math.floor(rand() * (dir === 'v' ? SIZE - len + 1 : SIZE)), c: Math.floor(rand() * (dir === 'h' ? SIZE - len + 1 : SIZE)) };
        if (canPlace(s, out)) { out.push(s); placed = true; }
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return out;
  }
}

/** Resolve a shot at `cell` against `ships`, given the cells already shot. Mirrors sea_fire on the server. */
export function fireAt(ships: Ship[], before: number[], cell: number): { hit: boolean; sunk: number[] | null; won: boolean } {
  const shot = new Set([...before, cell]);
  const ship = ships.find((s) => shipCells(s).includes(cell));
  if (!ship) return { hit: false, sunk: null, won: false };
  const cells = shipCells(ship);
  const sunk = cells.every((c) => shot.has(c)) ? cells : null;
  const won = ships.every((s) => shipCells(s).every((c) => shot.has(c)));
  return { hit: true, sunk, won };
}
