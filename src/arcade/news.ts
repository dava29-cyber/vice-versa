import { GAME_NAMES, type GameMatch } from './types';

/** What is waiting for me in the arcade: invites to answer and games where it is my move. */
export function arcadeNews(games: GameMatch[], uid: string, partner: string): { count: number; text: string } | null {
  const waiting = games.filter((g) => g.mode === 'duel' && (
    (g.status === 'invited' && g.opponent === uid) ||
    (g.status === 'active' && g.turn === uid) ||
    (g.status === 'setup' && !(g.state as { ready?: string[] })?.ready?.includes(uid))));
  if (!waiting.length) return null;
  const g = waiting[0];
  const text = g.status === 'invited' ? `${partner} challenged you to ${GAME_NAMES[g.game]}`
    : g.status === 'setup' ? `Place your fleet for ${GAME_NAMES[g.game]}`
    : `Your turn in ${GAME_NAMES[g.game]}`;
  return { count: waiting.length, text: waiting.length > 1 ? `${text} (+${waiting.length - 1} more)` : text };
}
