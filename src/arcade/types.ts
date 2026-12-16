import { tr } from '../i18n';
/** The arcade: games the two of you play against each other (or alone, for a record). */
export type GameKind = 'sea' | 'pool' | 'skyline';
export type MatchMode = 'duel' | 'solo';
/** invited → (setup, Sea Battle only) → active → done. A declined or cancelled invite ends as declined. */
export type MatchStatus = 'invited' | 'setup' | 'active' | 'done' | 'declined';

export interface GameMatch<S = unknown, M = unknown> {
  id: string;
  crew_id: string;
  game: GameKind;
  mode: MatchMode;
  created_by: string;
  /** The partner; null in solo play. */
  opponent: string | null;
  status: MatchStatus;
  /** Whose move it is. */
  turn: string | null;
  /** What both phones see. Each game has its own shape. */
  state: S;
  /** The move that led to `state`, so the other phone can play it back. */
  last_move: M | null;
  /** Moves made so far: a move is accepted only on top of the state it was made from. */
  seq: number;
  winner: string | null;
  /** Solo score (Skyline height). */
  score: number | null;
  created_at: string;
  updated_at: string;
}

/** Game names in the active language (read each time). */
export const GAME_NAMES: Record<GameKind, string> = {
  get sea() { return tr().arcade.games.sea; },
  get pool() { return tr().arcade.games.pool; },
  get skyline() { return tr().arcade.games.skyline; },
};

export const playersOf = (m: GameMatch) => [m.created_by, m.opponent].filter(Boolean) as string[];
export const otherPlayer = (m: GameMatch, uid: string) => (m.created_by === uid ? m.opponent : m.created_by);
export const isLive = (m: GameMatch) => m.status === 'invited' || m.status === 'setup' || m.status === 'active';
