// Playing against V: all three arcade games on this phone alone. The same screens and rules as a duel with the
// partner, with V's moves worked out here (vbot.ts) and nothing sent anywhere. The game is kept on this phone,
// so it can be picked up later.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { Icon } from '../components/Icon';
import { sfx } from '../lib/sound';
import { haptic } from '../lib/haptics';
import { friendlyError } from '../lib/errors';
import { fill, tr, useT } from '../i18n';
import type { Profile } from '../game/types';
import { ArcadeTop, type GameApi } from './Arcade';
import { PoolGame } from './PoolGame';
import { SeaGame } from './SeaGame';
import { GAME_NAMES, type GameMatch } from './types';
import * as rules from './matchLogic';
import { randomFleet, shipNames, FLEET, shipCells, type SeaState, type Ship } from './sea';
import { rackBalls, simulate } from './pool';
import { judge, startPool, type PoolMove, type PoolState } from './poolRules';
import { SkylineGame } from './SkylineGame';
import { startTower, type SkylineState } from './skyline';
import { poolPick, seaPick, skylinePick } from './vbot';
import { V_ID, vLine } from './vtalk';
import { useVSummary } from '../screens/v/VApp';
import { vFaceUrl, DEFAULT_LOOK } from '../art/vAvatar';
import './arcade.css';

type Kind = GameMatch['game'];
interface Saved { match: GameMatch; fleets: Record<string, Ship[]> }
const KEY = (kind: Kind, me: string) => `vv-vgame-${kind}-${me}`;

function fresh(kind: Kind, me: string): Saved {
  const initial = kind === 'skyline' ? { floors: startTower(), perfects: 0 }
    : kind === 'pool' ? startPool(rackBalls(Math.random)) : {};
  const m = rules.newDuel(kind, 'local', me, V_ID, [], initial);
  const fleets: Record<string, Ship[]> = {};
  if (kind === 'sea') {
    // V hides its fleet first; the game starts when yours is in the water
    m.status = 'setup';
    fleets[`${m.id}:${V_ID}`] = randomFleet();
    (m.state as SeaState).ready = [V_ID];
  } else {
    m.status = 'active';
    m.turn = me;
  }
  return { match: m, fleets };
}

function load(kind: Kind, me: string): Saved {
  try {
    const raw = localStorage.getItem(KEY(kind, me));
    if (raw) { const s = JSON.parse(raw) as Saved; if (s?.match?.game === kind) return s; }
  } catch { /* a broken save starts over */ }
  return fresh(kind, me);
}

/** V's side of the conversation: a face and a line, for a few seconds. */
export function VSays({ text, look }: { text: string | null; look?: Parameters<typeof vFaceUrl>[0] }) {
  const [shown, setShown] = useState<string | null>(null);
  useEffect(() => {
    if (!text) return;
    setShown(text);
    const t = setTimeout(() => setShown(null), 3800);
    return () => clearTimeout(t);
  }, [text]);
  return (
    <div className={`v-says ${shown ? 'on' : ''}`} role="status" aria-live="polite">
      {shown && <><img className="v-says-face" src={vFaceUrl(look ?? DEFAULT_LOOK)} alt="" width={34} height={34} /><span className="v-says-text"><b>V</b> {shown}</span></>}
    </div>
  );
}

export function VMatchView({ kind }: { kind: Kind }) {
  const t = useT();
  const s = useStore();
  const me = s.me!;
  const v = useVSummary();
  const [saved, setSaved] = useState<Saved>(() => load(kind, me.id));
  const [line, setLine] = useState<{ text: string; n: number } | null>(null);
  const [quiet, setQuiet] = useState(() => localStorage.getItem('vv-vgame-quiet') === '1');
  const busyUntil = useRef(0);
  const { match, fleets } = saved;

  const vProfile = useMemo(() => ({ id: V_ID, name: 'V', crew_id: me.crew_id } as unknown as Profile), [me.crew_id]);
  const say = useCallback((m: GameMatch) => {
    if (quiet) return;
    const ship = (cells: number[]) => {
      const fleet = fleets[`${m.id}:${(m.last_move as { by?: string } | null)?.by === V_ID ? me.id : V_ID}`] ?? [];
      const i = fleet.findIndex((x) => shipCells(x).includes(cells[0]));
      return i >= 0 ? shipNames()[FLEET.indexOf(fleet[i].len) + (fleet[i].len === 3 && fleet.findIndex((x) => x.len === 3) !== i ? 1 : 0)] : tr().arcade.sea.ship;
    };
    const text = vLine(m, me.id, { partner: 'V', ship });
    if (text) setLine((l) => ({ text, n: (l?.n ?? 0) + 1 }));
  }, [fleets, me.id, quiet]);

  // every change is kept on this phone
  const commit = useCallback((next: Saved) => {
    setSaved(next);
    try { localStorage.setItem(KEY(kind, me.id), JSON.stringify(next)); } catch { /* storage full: the game goes on */ }
  }, [kind, me.id]);

  // a new game is kept from the start, so leaving and coming back finds the same table
  useEffect(() => {
    try { if (!localStorage.getItem(KEY(kind, me.id))) localStorage.setItem(KEY(kind, me.id), JSON.stringify(saved)); } catch { /* fine */ }
  }, [kind, me.id, saved]);

  // a word to open the game
  useEffect(() => {
    if (match.seq === 0 && !quiet) {
      const l = tr().vgame.lines.start[kind];
      setLine({ text: l[Math.floor(Math.random() * l.length)], n: 1 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match.id]);

  // the end: a sound, as in a duel
  const ended = useRef(match.status === 'done');
  useEffect(() => {
    if (match.status === 'done' && !ended.current) {
      if (match.winner === me.id) { sfx.win(); haptic('success'); } else { sfx.lose(); haptic('fail'); }
    }
    ended.current = match.status === 'done';
  }, [match.status, match.winner, me.id]);

  // V's turn
  useEffect(() => {
    if (match.status !== 'active' || match.turn !== V_ID) return;
    const think = 700 + Math.random() * 700;
    const wait = Math.max(think, busyUntil.current - performance.now());
    const timer = setTimeout(() => {
      const m: GameMatch = structuredClone(match);
      if (kind === 'sea') {
        const st = m.state as SeaState;
        const cell = seaPick(st.shots[V_ID] ?? [], st.sunk[V_ID] ?? []);
        rules.seaFire(m, V_ID, cell, fleets);
        commit({ match: m, fleets });
        say(m);
        return;
      }
      if (kind === 'skyline') {
        const { move, state, missed } = skylinePick(m.state as SkylineState, V_ID);
        rules.move(m, V_ID, m.seq, move, state, me.id, missed ? me.id : null);
        commit({ match: m, fleets });
        say(m);
        return;
      }
      const st = m.state as PoolState;
      const shot = poolPick(st, V_ID, me.id);
      const start = st.balls.map((b) => (b.n === 0 && shot.place ? { n: 0, x: shot.place.x, y: shot.place.y } : { ...b }));
      const res = simulate(start, shot, { frames: false });
      const j = judge(st, { shooter: V_ID, other: me.id, firstHit: res.firstHit, pocketed: res.pocketed, railAfterContact: res.railAfterContact, balls: res.balls, call: shot.call });
      const mv: PoolMove = { by: V_ID, place: shot.place, vx: shot.vx, vy: shot.vy, spin: shot.spin, side: shot.side, call: shot.call, note: j.note };
      // the table plays the shot back before V lines up the next one
      busyUntil.current = performance.now() + res.duration * 1000 + 900;
      rules.move(m, V_ID, m.seq, mv, j.state, j.next, j.winner);
      commit({ match: m, fleets });
      setTimeout(() => say(m), Math.min(4000, res.duration * 1000));
    }, wait);
    return () => clearTimeout(timer);
  }, [match, fleets, kind, me.id, commit, say]);

  const api: GameApi = {
    match, me, partner: vProfile, myTurn: match.status === 'active' && match.turn === me.id,
    reload: async () => {},
    toast: s.toast,
    async move(mv, state, nextTurn, winner) {
      try {
        const m: GameMatch = structuredClone(match);
        rules.move(m, me.id, m.seq, mv, state, nextTurn, winner ?? null);
        commit({ match: m, fleets });
        say(m);
        return true;
      } catch (e) { s.toast(friendlyError(e), 'bad'); return false; }
    },
    async fire(cell) {
      try {
        const m: GameMatch = structuredClone(match);
        const mv = rules.seaFire(m, me.id, cell, fleets);
        commit({ match: m, fleets });
        say(m);
        return mv;
      } catch (e) { s.toast(friendlyError(e), 'bad'); return null; }
    },
    async fleets() { return rules.visibleFleets(match, me.id, fleets); },
    async place(ships) {
      const m: GameMatch = structuredClone(match);
      const f = { ...fleets };
      rules.seaPlace(m, me.id, ships, f);
      commit({ match: m, fleets: f });
    },
  };

  const again = () => { const n = fresh(kind, me.id); busyUntil.current = 0; commit(n); };
  const toggleQuiet = () => { const q = !quiet; setQuiet(q); localStorage.setItem('vv-vgame-quiet', q ? '1' : '0'); if (q) setLine(null); };

  const status = match.status === 'done' ? (match.winner === me.id ? t.arcade.youWon : fill(t.arcade.nameWon, { name: 'V' }))
    : match.status === 'setup' ? t.arcade.fleets : api.myTurn ? t.arcade.yourTurn : kind === 'pool' ? t.vgame.aiming : t.vgame.thinking;

  return (
    <div className={`arcade arcade-game game-${kind} vs-v`} role="dialog" aria-label={GAME_NAMES[kind]} data-status={match.status}>
      <ArcadeTop title={GAME_NAMES[kind]} sub={t.vgame.vs} onBack={() => s.openArcade({ view: 'hub' })}
        right={<>
          <span className={`turn-pill hud ${api.myTurn ? 'mine' : ''}`} data-turn={api.myTurn ? 'me' : 'them'}>{status}</span>
          <button className="icon-btn" aria-label={quiet ? t.vgame.talk : t.vgame.quiet} aria-pressed={quiet} onClick={toggleQuiet}><Icon name={quiet ? 'bell' : 'chat'} size={18} /></button>
        </>}
      />
      <div className="arcade-stage">
        <VSays key={line?.n ?? 0} text={line?.text ?? null} look={v?.look} />
        {kind === 'skyline' ? <SkylineGame key={match.id} api={api} />
          : kind === 'sea' ? <SeaGame key={match.id} api={api} /> : <PoolGame key={match.id} api={api} />}
        {match.status === 'done' && (
          <div className={`arcade-result ${match.winner === me.id ? 'won' : 'lost'}`} role="status">
            <div className="display arcade-result-title">{match.winner === me.id ? t.arcade.youWin : fill(t.arcade.nameWins, { name: 'V' })}</div>
            <div className="row" style={{ gap: 10 }}>
              <button className="btn ghost" onClick={() => s.openArcade({ view: 'hub' })}>{t.phone.arcade}</button>
              <button className="btn primary vs-v-again" onClick={again}>{t.vgame.newGame}</button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

