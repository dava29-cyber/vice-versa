import { GAME_NAMES, type GameMatch } from './types';
import { fill, tr } from '../i18n';

/** What is waiting for me in the arcade: invites to answer and games where it is my move. */
export function waitingGames(games: GameMatch[], uid: string): GameMatch[] {
  return games.filter((g) => g.mode === 'duel' && (
    (g.status === 'invited' && g.opponent === uid) ||
    (g.status === 'active' && g.turn === uid) ||
    (g.status === 'setup' && !(g.state as { ready?: string[] })?.ready?.includes(uid))));
}

export function arcadeNews(games: GameMatch[], uid: string, partner: string): { count: number; text: string } | null {
  const waiting = waitingGames(games, uid);
  if (!waiting.length) return null;
  const g = waiting[0];
  const t = tr().arcade;
  const text = g.status === 'invited' ? fill(t.newsChallenged, { name: partner, game: GAME_NAMES[g.game] })
    : g.status === 'setup' ? fill(t.newsPlaceFleet, { game: GAME_NAMES[g.game] })
    : fill(t.newsYourTurn, { game: GAME_NAMES[g.game] });
  return { count: waiting.length, text: waiting.length > 1 ? `${text} (+${waiting.length - 1} more)` : text };
}
