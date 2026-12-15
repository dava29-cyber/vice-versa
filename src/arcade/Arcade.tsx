import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../store';
import { backend } from '../backend';
import { Icon } from '../components/Icon';
import { Avatar } from '../components/Avatar';
import { confirmAsk } from '../components/Confirm';
import { friendlyError } from '../lib/errors';
import { sfx } from '../lib/sound';
import { haptic } from '../lib/haptics';
import type { Profile } from '../game/types';
import { GAME_NAMES, isLive, type GameKind, type GameMatch } from './types';
import { gameThumb } from './art';
import { startTower, type SkylineState } from './skyline';
import { SkylineGame, SkylinePractice } from './SkylineGame';
import { SeaGame } from './SeaGame';
import { PoolGame } from './PoolGame';
import { rackBalls } from './pool';
import './arcade.css';

const BLURB: Record<GameKind, string> = {
  sea: 'Hide five ships, then take turns firing. First to sink the other fleet wins.',
  pool: 'Solids or stripes, then the 8. Aim with your finger, pull to shoot.',
  skyline: 'Take turns stacking floors on one tower. Whoever misses loses.',
};

export function startState(kind: GameKind): object {
  if (kind === 'skyline') return { floors: startTower(), perfects: 0 } satisfies SkylineState;
  if (kind === 'pool') return { balls: rackBalls(Math.random), groups: {}, open: true, broken: false, ballInHand: false, fouls: 0 };
  return {};
}

const newer = (a: GameMatch | null, b: GameMatch | null) => {
  if (!a) return b;
  if (!b) return a;
  if (a.seq !== b.seq) return a.seq > b.seq ? a : b;
  return Date.parse(a.updated_at) > Date.parse(b.updated_at) ? a : b;
};

/** The newest copy of one game: from the crew refresh, the game's own live feed, or our own last answer. */
function useGame(id: string, me: string) {
  const { world } = useStore();
  const fromWorld = world?.games.find((g) => g.id === id) ?? null;
  const [live, setLive] = useState<GameMatch | null>(null);
  const watch = useRef<ReturnType<typeof backend.watchGame> | null>(null);
  const reload = useCallback(async () => {
    try { const m = await backend.getGame(id); if (m) setLive((p) => newer(p, m)); } catch { /* the crew refresh catches up */ }
  }, [id]);
  useEffect(() => {
    setLive(null);
    void reload();
    const w = backend.watchGame(id, me, (m) => setLive((p) => newer(p, m)));
    watch.current = w;
    const onVis = () => { if (document.visibilityState === 'visible') void reload(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { w.stop(); watch.current = null; document.removeEventListener('visibilitychange', onVis); };
  }, [id, me, reload]);
  const match = newer(fromWorld, live);
  return { match, reload, partnerHere: (uid: string) => watch.current?.here(uid) ?? false };
}

export default function Arcade() {
  const s = useStore();
  const r = s.arcade;
  if (!r || !s.world || !s.me) return null;
  if (r.view === 'match') return <MatchView key={r.id} id={r.id} />;
  if (r.view === 'practice') return <SkylinePractice onBack={() => s.openArcade({ view: 'hub' })} />;
  if (r.view === 'start') return <StartGame kind={r.game} />;
  return <Hub />;
}

/** From the safehouse: open the game that is on, or offer to start one. */
function StartGame({ kind }: { kind: GameKind }) {
  const s = useStore();
  const asked = useRef(false);
  useEffect(() => {
    if (asked.current) return;
    asked.current = true;
    const live = s.world!.games.find((g) => g.game === kind && g.mode === 'duel' && isLive(g));
    if (live) { s.openArcade({ view: 'match', id: live.id }); return; }
    const partner = s.partner;
    if (!partner) { s.toast('Your partner needs to join first.', 'info'); s.openArcade(null); return; }
    void (async () => {
      const ok = await confirmAsk({ title: `Play ${GAME_NAMES[kind]}?`, body: `${partner.name} gets an invite.`, ok: `Challenge ${partner.name}`, tone: 'primary' });
      if (!ok) { s.openArcade(null); return; }
      try {
        const id = await backend.inviteGame(kind, startState(kind));
        void backend.notify(partner.id, `${s.me!.name} challenged you`, `${GAME_NAMES[kind]}. Tap to answer.`, `/?game=${id}`);
        s.openArcade({ view: 'match', id });
        void s.refresh();
      } catch (e) {
        s.toast(friendlyError(e), 'bad');
        s.openArcade(null);
      }
    })();
  }, [kind, s]);
  return <div className="arcade-loading" />;
}

// ─── the menu ───

function Hub() {
  const s = useStore();
  const { world, me, partner } = s;
  const uid = me!.id;
  const games = world!.games;
  const [busy, setBusy] = useState<GameKind | null>(null);

  const challenge = async (kind: GameKind) => {
    if (!partner) { s.toast('Your partner needs to join first.', 'info'); return; }
    setBusy(kind);
    try {
      const id = await backend.inviteGame(kind, startState(kind));
      haptic('light');
      void backend.notify(partner.id, `${me!.name} challenged you`, `${GAME_NAMES[kind]}. Tap to answer.`, `/?game=${id}`);
      s.openArcade({ view: 'match', id });
      void s.refresh();
    } catch (e) {
      s.toast(friendlyError(e), 'bad');
    } finally {
      setBusy(null);
    }
  };

  const answer = async (g: GameMatch, accept: boolean) => {
    try {
      await backend.answerGame(g.id, accept);
      if (accept) {
        void backend.notify(g.created_by, `${me!.name} is in`, `${GAME_NAMES[g.game]} is on.`, `/?game=${g.id}`);
        s.openArcade({ view: 'match', id: g.id });
      }
      void s.refresh();
    } catch (e) {
      s.toast(friendlyError(e), 'bad');
    }
  };

  const history = games.filter((g) => g.mode === 'duel' && g.status === 'done').slice(0, 12);
  const name = (id: string | null) => (id === uid ? 'You' : partner?.id === id ? partner.name : 'Someone');

  return (
    <div className="arcade" role="dialog" aria-label="Arcade">
      <ArcadeTop title="Arcade" sub={partner ? `${me!.name} vs ${partner.name}` : me!.name} onBack={() => s.openArcade(null)} />
      <div className="arcade-scroll">
        {(['sea', 'pool', 'skyline'] as GameKind[]).map((kind) => {
          const g = games.find((x) => x.game === kind && x.mode === 'duel' && isLive(x));
          const done = games.filter((x) => x.game === kind && x.mode === 'duel' && x.status === 'done');
          const mine = done.filter((x) => x.winner === uid).length;
          const theirs = done.length - mine;
          const best = kind === 'skyline' ? Math.max(0, ...games.filter((x) => x.game === 'skyline' && x.mode === 'solo' && x.created_by === uid).map((x) => x.score ?? 0)) : 0;
          return (
            <section key={kind} className={`cabinet cabinet-${kind}`} data-game={kind}>
              <button className="cabinet-main" onClick={() => (g ? s.openArcade({ view: 'match', id: g.id }) : undefined)} disabled={!g} aria-label={`Open ${GAME_NAMES[kind]}`}>
                <img className="cabinet-art" src={gameThumb(kind)} alt="" />
                <div className="cabinet-text">
                  <div className="display cabinet-name">{GAME_NAMES[kind]}</div>
                  <div className="cabinet-blurb">{BLURB[kind]}</div>
                  {done.length > 0 && <div className="hud cabinet-score">You {mine} · {partner?.name ?? 'Partner'} {theirs}</div>}
                </div>
              </button>
              <div className="cabinet-actions">
                {!g && <button className="btn primary" disabled={busy !== null} onClick={() => void challenge(kind)}>{busy === kind ? 'Sending…' : kind === 'skyline' ? 'Challenge' : `Challenge ${partner?.name ?? 'partner'}`}</button>}
                {g && <MatchStatus g={g} uid={uid} partner={partner} onOpen={() => s.openArcade({ view: 'match', id: g.id })} onAnswer={(a) => void answer(g, a)} />}
                {kind === 'skyline' && (
                  <button className="btn ghost" onClick={() => s.openArcade({ view: 'practice', game: 'skyline' })}>
                    Practice{best > 0 ? ` · best ${best}` : ''}
                  </button>
                )}
              </div>
            </section>
          );
        })}

        <div className="section-title">Match history</div>
        {history.length === 0 && <div className="dim" style={{ fontSize: 14 }}>Finished games show up here.</div>}
        <ul className="arcade-history">
          {history.map((g) => {
            const resigned = (g.last_move as { resign?: string } | null)?.resign;
            return (
              <li key={g.id}>
                <button onClick={() => s.openArcade({ view: 'match', id: g.id })}>
                  <span className="hud">{GAME_NAMES[g.game]}</span>
                  <span className="grow">{g.winner === uid ? 'You won' : `${name(g.winner)} won`}{resigned ? ` (${resigned === uid ? 'you' : name(resigned)} gave up)` : ''}</span>
                  <span className="dim">{new Date(g.updated_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                </button>
              </li>
            );
          })}
        </ul>
      </div>
    </div>
  );
}

function MatchStatus({ g, uid, partner, onOpen, onAnswer }: { g: GameMatch; uid: string; partner: Profile | null; onOpen: () => void; onAnswer: (accept: boolean) => void }) {
  const p = partner?.name ?? 'Your partner';
  if (g.status === 'invited' && g.opponent === uid) {
    return (
      <div className="cabinet-invite">
        <span className="grow">{p} wants to play</span>
        <button className="btn ghost sm" onClick={() => onAnswer(false)}>Not now</button>
        <button className="btn primary sm" onClick={() => onAnswer(true)}>Play</button>
      </div>
    );
  }
  const label = g.status === 'invited' ? `Waiting for ${p}` : g.status === 'setup' ? 'Placing fleets' : g.turn === uid ? 'Your turn' : `${p}’s turn`;
  return <button className={`btn ${g.turn === uid || (g.status === 'setup' && !(g.state as { ready?: string[] }).ready?.includes(uid)) ? 'primary' : 'ghost'}`} onClick={onOpen}>{label}</button>;
}

export function ArcadeTop({ title, sub, onBack, right }: { title: string; sub?: string; onBack: () => void; right?: ReactNode }) {
  return (
    <div className="arcade-top">
      <button className="icon-btn" aria-label="Back" onClick={onBack}><Icon name="chevron" style={{ transform: 'rotate(180deg)' }} /></button>
      <div className="grow">
        <div className="display arcade-title">{title}</div>
        {sub && <div className="hud dim" style={{ fontSize: 12 }}>{sub}</div>}
      </div>
      {right}
    </div>
  );
}

// ─── one game ───

/** What a game screen gets: the game, who is who, and moves that also tell the other phone. */
export interface GameApi {
  match: GameMatch;
  me: Profile;
  partner: Profile;
  myTurn: boolean;
  /** Pool and Skyline: the move as worked out on this phone. False when the server refused it. */
  move: (move: unknown, state: unknown, nextTurn: string, winner?: string | null) => Promise<boolean>;
  /** Sea Battle. */
  fire: (cell: number) => Promise<import('./sea').SeaMove | null>;
  reload: () => Promise<void>;
  toast: (t: string, tone?: 'good' | 'bad' | 'info') => void;
}

function MatchView({ id }: { id: string }) {
  const s = useStore();
  const me = s.me!;
  const partnerP = s.partner;
  const { match, reload, partnerHere } = useGame(id, me.id);
  const seen = useRef<{ turn: string | null; status: string } | null>(null);

  // a sound when it becomes my turn or the game ends while I am watching
  useEffect(() => {
    if (!match) return;
    const prev = seen.current;
    seen.current = { turn: match.turn, status: match.status };
    if (!prev) return;
    if (match.status === 'done' && prev.status !== 'done') {
      if (match.winner === me.id) { sfx.win(); haptic('success'); } else { sfx.lose(); haptic('fail'); }
    } else if (match.turn === me.id && prev.turn !== me.id && match.status === 'active') {
      sfx.yourTurn();
    }
  }, [match, me.id]);

  const tellPartner = useCallback((after: GameMatch | null, fallbackWinner?: string | null) => {
    if (!partnerP || partnerHere(partnerP.id)) return;
    const name = GAME_NAMES[after?.game ?? match!.game];
    const winner = after?.winner ?? fallbackWinner ?? null;
    if (winner === me.id) void backend.notify(partnerP.id, `${me.name} won ${name}`, 'Rematch?', `/?game=${id}`);
    else if (winner === partnerP.id) void backend.notify(partnerP.id, `You won ${name}`, `${me.name} is out.`, `/?game=${id}`);
    else void backend.notify(partnerP.id, 'Your turn', `${name} with ${me.name}`, `/?game=${id}`);
  }, [id, match, me.id, me.name, partnerHere, partnerP]);

  if (!match) {
    return (
      <div className="arcade" role="dialog" aria-label="Game">
        <ArcadeTop title="Arcade" onBack={() => s.openArcade({ view: 'hub' })} />
        <div className="arcade-empty dim">{s.world?.games.length === 0 ? 'Loading…' : 'This game isn’t here any more.'}</div>
      </div>
    );
  }
  if (!partnerP) return null;

  const api: GameApi = {
    match, me, partner: partnerP, myTurn: match.status === 'active' && match.turn === me.id, reload,
    toast: s.toast,
    async move(mv, state, nextTurn, winner) {
      try {
        await backend.gameMove(match.id, match.seq, mv, state, nextTurn, winner ?? null);
        tellPartner(null, winner ?? null);
        await reload();
        return true;
      } catch (e) {
        s.toast(friendlyError(e), 'bad');
        await reload();
        return false;
      }
    },
    async fire(cell) {
      try {
        const r = await backend.seaFire(match.id, cell);
        await reload();
        tellPartner(null, null);
        return r;
      } catch (e) {
        s.toast(friendlyError(e), 'bad');
        await reload();
        return null;
      }
    },
  };

  const giveUp = async () => {
    const live = match.status === 'invited' ? 'Cancel this game?' : 'Give up this game?';
    if (!(await confirmAsk({ title: live, body: match.status === 'invited' ? undefined : `${partnerP.name} gets the win.`, ok: match.status === 'invited' ? 'Cancel game' : 'Give up', tone: 'bad' }))) return;
    try {
      await backend.leaveGame(match.id);
      if (match.status !== 'invited') void backend.notify(partnerP.id, `${me.name} gave up`, `You win ${GAME_NAMES[match.game]}.`, `/?game=${id}`);
      await reload();
      void s.refresh();
    } catch (e) { s.toast(friendlyError(e), 'bad'); }
  };

  const rematch = async () => {
    try {
      const nid = await backend.inviteGame(match.game, startState(match.game));
      void backend.notify(partnerP.id, `${me.name} wants a rematch`, `${GAME_NAMES[match.game]}. Tap to answer.`, `/?game=${nid}`);
      s.openArcade({ view: 'match', id: nid });
      void s.refresh();
    } catch (e) { s.toast(friendlyError(e), 'bad'); }
  };

  const answer = async (accept: boolean) => {
    try {
      await backend.answerGame(match.id, accept);
      if (accept) void backend.notify(partnerP.id, `${me.name} is in`, `${GAME_NAMES[match.game]} is on.`, `/?game=${id}`);
      await reload();
      void s.refresh();
      if (!accept) s.openArcade({ view: 'hub' });
    } catch (e) { s.toast(friendlyError(e), 'bad'); }
  };

  const status = match.status === 'done'
    ? (match.winner === me.id ? 'You won' : `${partnerP.name} won`)
    : match.status === 'declined' ? 'Not played'
    : match.status === 'invited' ? 'Invite' : match.status === 'setup' ? 'Fleets' : api.myTurn ? 'Your turn' : `${partnerP.name}’s turn`;

  const live = isLive(match);
  return (
    <div className={`arcade arcade-game game-${match.game}`} role="dialog" aria-label={GAME_NAMES[match.game]} data-status={match.status}>
      <ArcadeTop title={GAME_NAMES[match.game]} sub={`${me.name} vs ${partnerP.name}`} onBack={() => s.openArcade({ view: 'hub' })}
        right={<>
          <span className={`turn-pill hud ${api.myTurn ? 'mine' : ''}`} data-turn={api.myTurn ? 'me' : 'them'}>{status}</span>
          {live && <button className="icon-btn" aria-label={match.status === 'invited' ? 'Cancel game' : 'Give up'} onClick={() => void giveUp()}><Icon name="x" size={18} /></button>}
        </>}
      />
      <div className="arcade-stage">
        {match.game === 'skyline' && <SkylineGame api={api} />}
        {match.game === 'sea' && <SeaGame api={api} />}
        {match.game === 'pool' && <PoolGame api={api} />}

        {match.status === 'invited' && match.opponent === me.id && (
          <div className="arcade-card panel" role="alertdialog" aria-label="Invite">
            <Avatar p={partnerP} size={56} />
            <div className="display" style={{ fontSize: 26 }}>{partnerP.name} challenged you</div>
            <div className="dim">{BLURB[match.game]}</div>
            <div className="row" style={{ gap: 10, width: '100%' }}>
              <button className="btn ghost grow" onClick={() => void answer(false)}>Not now</button>
              <button className="btn primary grow" onClick={() => void answer(true)}>Play</button>
            </div>
          </div>
        )}
        {match.status === 'invited' && match.created_by === me.id && match.game !== 'sea' && (
          <div className="arcade-card panel" role="status">
            <Avatar p={partnerP} size={56} />
            <div className="display" style={{ fontSize: 24 }}>Waiting for {partnerP.name}</div>
            <div className="dim">They got a notification. You’ll hear when they’re in.</div>
          </div>
        )}
        {match.status === 'declined' && (
          <div className="arcade-card panel" role="status">
            <div className="display" style={{ fontSize: 24 }}>{match.created_by === me.id ? `${partnerP.name} passed this time` : 'Not played'}</div>
            <button className="btn primary" onClick={() => s.openArcade({ view: 'hub' })}>Back to the arcade</button>
          </div>
        )}
        {match.status === 'done' && (
          <div className={`arcade-result ${match.winner === me.id ? 'won' : 'lost'}`} role="status">
            <div className="display arcade-result-title">{match.winner === me.id ? 'You win' : `${partnerP.name} wins`}</div>
            {(match.last_move as { resign?: string } | null)?.resign && <div className="dim">{(match.last_move as { resign: string }).resign === me.id ? 'You gave up.' : `${partnerP.name} gave up.`}</div>}
            <div className="row" style={{ gap: 10 }}>
              <button className="btn ghost" onClick={() => s.openArcade({ view: 'hub' })}>Arcade</button>
              {!s.world?.games.some((g) => g.game === match.game && g.mode === 'duel' && isLive(g)) && <button className="btn primary" onClick={() => void rematch()}>Rematch</button>}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function usePrefersReducedMotion() {
  return useMemo(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches, []);
}
