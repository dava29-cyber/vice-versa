/** What V says about a game: the moment a move made, and a line for it in V's voice. */
import { tr } from '../i18n';
import type { GameMatch } from './types';
import type { SeaMove } from './sea';
import type { PoolMove, PoolState } from './poolRules';

export type Moment = 'hit' | 'sank' | 'miss' | 'pot' | 'foul' | 'break' | 'win' | 'lose';
export const V_ID = 'v-bot';

/** The moment the last move made, from the match alone (so it works for a duel watched from either phone). */
export function momentOf(m: GameMatch): { by: string; moment: Moment; sunk?: number[] } | null {
  const mv = m.last_move as (Partial<SeaMove & PoolMove> & { by?: string; resign?: string }) | null;
  if (!mv?.by || mv.resign) return null;
  if (m.status === 'done') return { by: mv.by, moment: m.winner === mv.by ? 'win' : 'lose' };
  if (m.game === 'sea') return { by: mv.by, moment: mv.sunk ? 'sank' : mv.hit ? 'hit' : 'miss', sunk: mv.sunk ?? undefined };
  if (m.game === 'pool') {
    const st = m.state as PoolState;
    if (typeof mv.note === 'string' && mv.note.startsWith('Break')) return { by: mv.by, moment: 'break' };
    if (st.ballInHand && m.turn !== mv.by) return { by: mv.by, moment: 'foul' };
    return { by: mv.by, moment: m.turn === mv.by ? 'pot' : 'miss' };
  }
  return null;
}

const pick = (a: readonly string[], rand: () => number) => a[Math.floor(rand() * a.length)] ?? null;
const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? '');

/**
 * V's line for the last move, or null when V keeps quiet. Against V, V talks about its own shots and yours;
 * in a duel V only speaks up about the partner's big moments. Small moments (a hit, a pot, a miss) get a word
 * only now and then, so V doesn't talk over the game.
 */
export function vLine(m: GameMatch, me: string, opts: { partner: string; ship?: (cells: number[]) => string; rand?: () => number } ): string | null {
  const rand = opts.rand ?? Math.random;
  const at = momentOf(m);
  if (!at) return null;
  const L = tr().vgame.lines;
  const vars = { name: opts.partner, ship: at.sunk && opts.ship ? opts.ship(at.sunk) : tr().arcade.sea.ship };
  const small = at.moment === 'hit' || at.moment === 'pot' || at.moment === 'miss';
  const vsV = m.created_by === V_ID || m.opponent === V_ID;
  if (vsV) {
    if (small && rand() > 0.45) return null;
    const who = at.by === V_ID ? L.v : L.you;
    const key = at.moment === 'lose' ? null : at.moment;
    // a lost game is the other side's win
    const line = key ? pick(who[key], rand) : pick((at.by === V_ID ? L.you : L.v).win, rand);
    return line ? fill(line, vars) : null;
  }
  if (at.by === me) {
    const l = at.moment === 'lose' ? pick(L.partner.win, rand) : null;
    return l ? fill(l, vars) : null;
  }
  const key = at.moment === 'sank' ? 'sank' : at.moment === 'foul' ? 'foul' : at.moment === 'win' ? 'win' : at.moment === 'lose' ? 'lose' : at.moment === 'pot' && rand() < 0.25 ? 'pot' : null;
  const line = key ? pick(L.partner[key], rand) : null;
  return line ? fill(line, vars) : null;
}
