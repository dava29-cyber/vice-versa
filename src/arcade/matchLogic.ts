/**
 * The rules the server applies to a match (supabase/schema.sql, "arcade"), as plain functions.
 * The demo backend plays by these so demo games behave like real ones.
 */
import type { GameKind, GameMatch } from './types';
import { emptySea, fireAt, shipCells, validFleet, type SeaMove, type SeaState, type Ship } from './sea';

const err = (m: string) => new Error(m);
const now = () => new Date().toISOString();

export function assertPlayer(m: GameMatch, me: string) {
  if (me !== m.created_by && me !== m.opponent) throw err('That isn’t your game');
}

export function newDuel(kind: GameKind, crew: string, me: string, opp: string | null, existing: GameMatch[], start: object = {}): GameMatch {
  if (!opp) throw err('Your partner hasn’t joined yet');
  if (existing.some((g) => g.game === kind && g.mode === 'duel' && ['invited', 'setup', 'active'].includes(g.status))) {
    throw err('You already have a game of that going');
  }
  return {
    id: crypto.randomUUID(), crew_id: crew, game: kind, mode: 'duel', created_by: me, opponent: opp, status: 'invited',
    turn: null, state: kind === 'sea' ? emptySea() : start, last_move: null, seq: 0, winner: null, score: null,
    created_at: now(), updated_at: now(),
  };
}

export function answer(m: GameMatch, me: string, accept: boolean) {
  assertPlayer(m, me);
  if (m.status !== 'invited' || me !== m.opponent) throw err('There’s nothing to answer');
  m.updated_at = now();
  if (!accept) { m.status = 'declined'; m.turn = null; return; }
  m.status = m.game === 'sea' ? 'setup' : 'active';
  m.turn = m.created_by;
  if (m.game === 'sea') seaStart(m);
}

export function leave(m: GameMatch, me: string) {
  assertPlayer(m, me);
  m.updated_at = now();
  if (m.status === 'invited') { m.status = 'declined'; m.turn = null; return; }
  if (m.status !== 'setup' && m.status !== 'active') throw err('That game is over');
  m.status = 'done'; m.turn = null; m.winner = me === m.created_by ? m.opponent : m.created_by;
  m.last_move = { resign: me }; m.seq++;
}

export function move(m: GameMatch, me: string, atSeq: number, mv: unknown, state: unknown, nextTurn: string, won: string | null) {
  assertPlayer(m, me);
  if (m.game !== 'pool' && m.game !== 'skyline') throw err('That game moves another way');
  if (m.status !== 'active') throw err('That game isn’t on');
  if (m.turn !== me) throw err('It’s not your turn');
  if (m.seq !== atSeq) throw err('The game moved on. Have a look first.');
  if (nextTurn !== m.created_by && nextTurn !== m.opponent) throw err('Next turn must be one of you');
  m.state = state; m.last_move = mv; m.seq++; m.winner = won; m.turn = won ? null : nextTurn;
  m.status = won ? 'done' : 'active'; m.updated_at = now();
}

function seaStart(m: GameMatch) {
  if (m.status === 'setup' && (m.state as SeaState).ready.length === 2) { m.status = 'active'; m.turn = m.created_by; }
}

/** `fleets` holds every player's ships by match and player: the demo's stand-in for the server's hidden table. */
export function seaPlace(m: GameMatch, me: string, ships: Ship[], fleets: Record<string, Ship[]>) {
  assertPlayer(m, me);
  if (m.game !== 'sea') throw err('There are no ships in that game');
  if (m.status !== 'invited' && m.status !== 'setup') throw err('The fleets are already out');
  if (m.status === 'invited' && me !== m.created_by) throw err('Accept the game first');
  const st = m.state as SeaState;
  if (st.ready.includes(me)) throw err('Your fleet is already in the water');
  if (!validFleet(ships)) throw err('That fleet doesn’t fit: five ships, on the board, not overlapping');
  fleets[`${m.id}:${me}`] = ships.map((s) => ({ r: s.r, c: s.c, len: s.len, dir: s.dir }));
  st.ready = [...st.ready, me];
  m.updated_at = now();
  seaStart(m);
}

export function seaFire(m: GameMatch, me: string, cell: number, fleets: Record<string, Ship[]>): SeaMove {
  assertPlayer(m, me);
  if (m.game !== 'sea') throw err('There are no ships in that game');
  if (m.status !== 'active') throw err('That game isn’t on');
  if (m.turn !== me) throw err('It’s not your turn');
  if (!Number.isInteger(cell) || cell < 0 || cell > 99) throw err('That’s off the map');
  const st = m.state as SeaState;
  const mine = st.shots[me] ?? [];
  if (mine.some((s) => s.c === cell)) throw err('You already fired there');
  const opp = (me === m.created_by ? m.opponent : m.created_by)!;
  const res = fireAt(fleets[`${m.id}:${opp}`] ?? [], mine.map((s) => s.c), cell);
  st.shots = { ...st.shots, [me]: [...mine, { c: cell, hit: res.hit, sunk: !!res.sunk }] };
  if (res.sunk) st.sunk = { ...st.sunk, [me]: [...(st.sunk[me] ?? []), res.sunk] };
  const mv: SeaMove = { by: me, c: cell, hit: res.hit, sunk: res.sunk };
  m.last_move = mv; m.seq++; m.updated_at = now();
  // a hit (sinking a ship included) fires again; only a miss passes the turn
  if (res.won) { m.status = 'done'; m.winner = me; m.turn = null; } else m.turn = res.hit ? me : opp;
  return mv;
}

/** Which fleets a player may see: their own, and both once the game is over. */
export function visibleFleets(m: GameMatch, me: string, fleets: Record<string, Ship[]>) {
  return [m.created_by, m.opponent].filter((p): p is string => !!p && (p === me || m.status === 'done'))
    .filter((p) => fleets[`${m.id}:${p}`]).map((p) => ({ player: p, ships: fleets[`${m.id}:${p}`] }));
}

export { shipCells };
