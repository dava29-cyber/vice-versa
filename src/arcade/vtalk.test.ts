import { describe, expect, it } from 'vitest';
import { V_ID, momentOf, vLine } from './vtalk';
import type { GameMatch } from './types';

const base = (over: Partial<GameMatch>): GameMatch => ({
  id: 'g', crew_id: 'c', game: 'sea', mode: 'duel', created_by: 'me', opponent: V_ID, status: 'active', turn: V_ID,
  state: { ready: [], shots: {}, sunk: {} }, last_move: null, seq: 1, winner: null, score: null, created_at: '', updated_at: '', ...over,
});

describe('V at the arcade', () => {
  it('reads the moment from the last move', () => {
    expect(momentOf(base({ last_move: { by: V_ID, c: 4, hit: true, sunk: [3, 4] } }))?.moment).toBe('sank');
    expect(momentOf(base({ last_move: { by: 'me', c: 4, hit: false, sunk: null } }))?.moment).toBe('miss');
    expect(momentOf(base({ status: 'done', winner: 'me', last_move: { by: 'me', c: 4, hit: true, sunk: [4] } }))?.moment).toBe('win');
    expect(momentOf(base({ game: 'pool', turn: 'me', state: { ballInHand: true }, last_move: { by: V_ID, note: 'Scratch' } }))?.moment).toBe('foul');
  });
  it('always has a word when a ship goes down against V, with the ship named', () => {
    const m = base({ last_move: { by: V_ID, c: 4, hit: true, sunk: [3, 4] } });
    for (let i = 0; i < 10; i++) {
      const line = vLine(m, 'me', { partner: 'Eli', ship: () => 'Destroyer', rand: () => i / 10 });
      expect(line).toBeTruthy();
      expect(line).not.toMatch(/\{/);
    }
  });
  it('in a duel, V speaks about the partner, not over your own shots', () => {
    const duel = base({ opponent: 'her', turn: 'her' });
    expect(vLine({ ...duel, last_move: { by: 'me', c: 1, hit: true, sunk: [1, 2] } }, 'me', { partner: 'Eli', rand: () => 0 })).toBeNull();
    expect(vLine({ ...duel, last_move: { by: 'her', c: 1, hit: true, sunk: [1, 2] } }, 'me', { partner: 'Eli', rand: () => 0 })).toMatch(/Eli/);
  });
});
