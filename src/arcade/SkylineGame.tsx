import { useEffect, useRef, useState } from 'react';
import { useStore } from '../store';
import { backend } from '../backend';
import { sfx } from '../lib/sound';
import { haptic } from '../lib/haptics';
import { SkylineView, type DropEvent } from './skylineView';
import { startTower, type Floor, type SkylineMove, type SkylineState } from './skyline';
import { ArcadeTop, type GameApi } from './Arcade';

/** The canvas and the tap that drops a floor. */
function useSkyline(onDrop: (e: DropEvent) => void) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<SkylineView | null>(null);
  const cb = useRef(onDrop);
  cb.current = onDrop;
  useEffect(() => {
    const v = new SkylineView(canvas.current!, (e) => cb.current(e));
    view.current = v;
    const ro = new ResizeObserver(() => v.resize());
    ro.observe(canvas.current!);
    return () => { ro.disconnect(); v.destroy(); view.current = null; };
  }, []);
  return { canvas, view };
}

function feel(e: DropEvent, streak: number) {
  if (!e.drop.placed) { sfx.topple(); haptic('fail'); return; }
  if (e.drop.perfect) { sfx.perfect(streak); haptic('medium'); } else { sfx.stack(e.level); sfx.chop(); haptic('light'); }
}

function Stage({ canvas, onTap, children }: { canvas: React.RefObject<HTMLCanvasElement>; onTap: () => void; children?: React.ReactNode }) {
  return (
    <div className="sky-stage" data-testid="skyline-stage"
      onPointerDown={(e) => { if ((e.target as HTMLElement).closest('button')) return; e.preventDefault(); onTap(); }}
      onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); onTap(); } }} tabIndex={0} aria-label="Tap to drop the floor">
      <canvas ref={canvas} className="sky-canvas" />
      {children}
    </div>
  );
}

// ─── two players, one tower ───

export function SkylineGame({ api }: { api: GameApi }) {
  const { match, me, partner, myTurn } = api;
  const state = match.state as SkylineState;
  const shownSeq = useRef(match.seq);
  const [busy, setBusy] = useState(false);
  const [streak, setStreak] = useState(state.perfects ?? 0);
  const [replaying, setReplaying] = useState(false);
  const pending = useRef(false);
  const replayingNow = useRef(false); // set at once, before the state update reaches the turn effect below

  const { canvas, view } = useSkyline(async (e) => {
    const next = (state.perfects ?? 0);
    const s2 = e.drop.perfect ? next + 1 : 0;
    setStreak(s2);
    feel(e, s2);
    const floors = e.drop.placed ? [...(match.state as SkylineState).floors, e.drop.placed] : (match.state as SkylineState).floors;
    const mv: SkylineMove = { by: me.id, level: e.level, offset: e.offset, t: e.t };
    setBusy(true);
    pending.current = true;
    const ok = await api.move(mv, { floors, perfects: s2 } satisfies SkylineState, partner.id, e.drop.placed ? null : partner.id);
    pending.current = false;
    setBusy(false);
    if (!ok) view.current?.setTower((match.state as SkylineState).floors);
    if (!e.drop.placed) view.current?.showAll();
  });

  // first paint and every change that came from the other phone
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    const st = match.state as SkylineState;
    const mv = match.last_move as SkylineMove | null;
    if (match.seq === shownSeq.current) {
      if (v.level === 1 || v.level !== st.floors.length) v.setTower(st.floors, true);
    } else if (match.seq === shownSeq.current + 1 && mv && mv.by !== me.id && mv.level === v.level) {
      // play the partner's drop, then settle on what the server holds
      setReplaying(true);
      replayingNow.current = true;
      v.replay(mv.level, mv.offset, mv.t, () => {
        const placed = st.floors.length > mv.level;
        feel({ level: mv.level, offset: mv.offset, t: mv.t, drop: { placed: placed ? st.floors[mv.level] : null, cut: null, perfect: (st.perfects ?? 0) > 0 } }, st.perfects ?? 0);
        setStreak(st.perfects ?? 0);
        setTimeout(() => { v.setTower(st.floors); replayingNow.current = false; setReplaying(false); if (match.status === 'done') v.showAll(); }, 250);
      });
    } else if (!pending.current) {
      v.setTower(st.floors, true);
      if (match.status === 'done') v.showAll();
    }
    shownSeq.current = match.seq;
  }, [match, me.id, view]);

  // my turn: slide the next floor
  useEffect(() => {
    const v = view.current;
    if (!v) return;
    if (myTurn && !busy && !replaying && !replayingNow.current) { if (!v.isSliding()) v.startTurn(); } else if (!myTurn) v.stopTurn();
  }, [myTurn, busy, replaying, view, match.seq]);

  useEffect(() => { if (match.status === 'done') view.current?.showAll(); }, [match.status, view]);

  const height = Math.max(0, state.floors.length - 1);
  const loser = match.status === 'done' && match.winner ? (match.winner === me.id ? partner.name : 'You') : null;
  return (
    <Stage canvas={canvas} onTap={() => { if (myTurn && !busy) view.current?.tap(); }}>
      <div className="sky-hud">
        <div className="display sky-score" aria-label={`Tower height ${height}`}>{height}</div>
        <div className="hud sky-sub">
          {match.status !== 'active' ? (loser ? `${loser} missed` : '') : replaying ? `${partner.name} drops…` : myTurn ? (busy ? 'Sending…' : 'Your floor: tap to drop') : `${partner.name}’s floor`}
        </div>
        {streak > 1 && match.status === 'active' && <div className="hud sky-streak">Perfect ×{streak}</div>}
      </div>
    </Stage>
  );
}

// ─── practice ───

export function SkylinePractice({ onBack }: { onBack: () => void }) {
  const s = useStore();
  const uid = s.me!.id;
  const best0 = Math.max(0, ...(s.world?.games ?? []).filter((g) => g.game === 'skyline' && g.mode === 'solo' && g.created_by === uid).map((g) => g.score ?? 0));
  const [best, setBest] = useState(best0);
  const [height, setHeight] = useState(0);
  const [streak, setStreak] = useState(0);
  const [phase, setPhase] = useState<'ready' | 'play' | 'over'>('ready');
  const [record, setRecord] = useState(false);
  const tower = useRef<Floor[]>(startTower());
  const streakRef = useRef(0);

  const { canvas, view } = useSkyline((e) => {
    const s2 = e.drop.perfect ? streakRef.current + 1 : 0;
    streakRef.current = s2;
    setStreak(s2);
    feel(e, s2);
    if (e.drop.placed) {
      tower.current = [...tower.current, e.drop.placed];
      setHeight(tower.current.length - 1);
      setTimeout(() => view.current?.startTurn(), 140);
    } else {
      const score = tower.current.length - 1;
      setPhase('over');
      view.current?.showAll();
      setRecord(score > best);
      if (score > best) setBest(score);
      if (score > 0) void backend.soloScore('skyline', score).then(() => s.refresh()).catch(() => {});
    }
  });

  useEffect(() => { view.current?.setTower(tower.current, true); }, [view]);

  const start = () => {
    tower.current = startTower();
    streakRef.current = 0;
    setStreak(0); setHeight(0); setPhase('play');
    view.current?.showAll(false);
    view.current?.setTower(tower.current, true);
    view.current?.startTurn();
  };

  return (
    <div className="arcade arcade-game game-skyline" role="dialog" aria-label="Skyline practice">
      <ArcadeTop title="Skyline" sub="Practice" onBack={onBack} right={<span className="turn-pill hud">Best {best}</span>} />
      <div className="arcade-stage">
        <Stage canvas={canvas} onTap={() => { if (phase === 'play') view.current?.tap(); else if (phase === 'ready') start(); }}>
          <div className="sky-hud">
            <div className="display sky-score" aria-label={`Tower height ${height}`}>{height}</div>
            {phase === 'play' && streak > 1 && <div className="hud sky-streak">Perfect ×{streak}</div>}
            {phase === 'ready' && <div className="hud sky-sub">Tap to start. Tap again to drop each floor.</div>}
          </div>
          {phase === 'over' && (
            <div className="arcade-result" role="status">
              <div className="display arcade-result-title">{height} {height === 1 ? 'floor' : 'floors'}</div>
              <div className="dim">{record ? 'New record.' : `Your record is ${best}.`}</div>
              <div className="row" style={{ gap: 10 }}>
                <button className="btn ghost" onClick={onBack}>Arcade</button>
                <button className="btn primary" onClick={start}>Play again</button>
              </div>
            </div>
          )}
        </Stage>
      </div>
    </div>
  );
}
