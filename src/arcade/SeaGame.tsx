import { useEffect, useMemo, useRef, useState } from 'react';
import { backend } from '../backend';
import { sfx } from '../lib/sound';
import { haptic } from '../lib/haptics';
import { friendlyError } from '../lib/errors';
import type { GameApi } from './Arcade';
import { FLEET, shipNames, SIZE, canPlace, randomFleet, shipCells, type SeaMove, type SeaState, type Ship } from './sea';
import { fill, plural, tr, useT } from '../i18n';
import { fmtNum } from '../i18n/format';

const COLS = 'ABCDEFGHIJ';
export const cellName = (c: number) => `${COLS[c % SIZE]}${Math.floor(c / SIZE) + 1}`;

/** Which ship of a fleet sits on these cells (by length; the two 3s are told apart by order). */
function nameFor(cells: number[], fleet: Ship[] | null): string {
  if (fleet) {
    const i = fleet.findIndex((s) => shipCells(s).includes(cells[0]));
    if (i >= 0) return shipNames()[FLEET.indexOf(fleet[i].len) + (fleet[i].len === 3 && fleet.findIndex((s) => s.len === 3) !== i ? 1 : 0)];
  }
  const n = shipNames();
  return ({ 5: n[0], 4: n[1], 2: n[4] } as Record<number, string>)[cells.length] ?? tr().arcade.sea.ship;
}

const shipFromCells = (cells: number[]): Ship => {
  const s = [...cells].sort((a, b) => a - b);
  return { r: Math.floor(s[0] / SIZE), c: s[0] % SIZE, len: s.length, dir: s.length > 1 && s[1] - s[0] === 1 ? 'h' : 'v' };
};

interface Fx { cell: number; kind: 'hit' | 'miss' | 'sunk'; n: number; board: 'them' | 'me' }

export function SeaGame({ api }: { api: GameApi }) {
  const t = useT();
  const { match, me, partner } = api;
  const st = match.state as SeaState;
  const [fleets, setFleets] = useState<{ player: string; ships: Ship[] }[] | null>(null);
  const mine = fleets?.find((f) => f.player === me.id)?.ships ?? null;
  const theirs = fleets?.find((f) => f.player === partner.id)?.ships ?? null;
  const ready = st.ready?.includes(me.id) ?? false;

  useEffect(() => {
    let on = true;
    (api.fleets ? api.fleets() : backend.seaFleets(match.id)).then((f) => on && setFleets(f)).catch(() => on && setFleets([]));
    return () => { on = false; };
  }, [match.id, ready, match.status]);

  const placing = !ready && (match.status === 'setup' || (match.status === 'invited' && match.created_by === me.id));
  if (placing) return <Harbor api={api} onPlaced={(ships) => setFleets([{ player: me.id, ships }])} />;
  if ((match.status === 'invited' && !ready) || match.status === 'declined') return <div className="sea-wrap"><Board label={t.arcade.sea.theirWaters} shots={[]} sunk={[]} /></div>;
  if (match.status === 'setup' || match.status === 'invited') {
    return (
      <div className="sea-wrap">
        <div className="sea-note hud" role="status">{t.arcade.sea.fleetIn} {fill(match.status === 'invited' ? t.arcade.sea.waitAccept : t.arcade.sea.waitFleet, { name: partner.name })}</div>
        <Board label={t.arcade.sea.yourFleet} ships={mine ?? []} shots={st.shots?.[partner.id] ?? []} sunk={[]} />
      </div>
    );
  }
  return <Battle api={api} mine={mine} theirs={theirs} />;
}

// ─── the battle ───

function Battle({ api, mine, theirs }: { api: GameApi; mine: Ship[] | null; theirs: Ship[] | null }) {
  const t = useT();
  const { match, me, partner, myTurn } = api;
  const st = match.state as SeaState;
  const myShots = st.shots?.[me.id] ?? [];
  const theirShots = st.shots?.[partner.id] ?? [];
  const [aiming, setAiming] = useState<number | null>(null);
  const [fx, setFx] = useState<Fx[]>([]);
  const [news, setNews] = useState<string | null>(null);
  const seq = useRef(match.seq);
  const fxN = useRef(0);

  const boom = (cell: number, mv: Pick<SeaMove, 'hit' | 'sunk'>, board: Fx['board']) => {
    const n = ++fxN.current;
    const kind = mv.sunk ? 'sunk' : mv.hit ? 'hit' : 'miss';
    setFx((f) => [...f.filter((x) => x.cell !== cell || x.board !== board), { cell, kind, n, board }]);
    setTimeout(() => setFx((f) => f.filter((x) => x.n !== n)), 1400);
    if (mv.sunk) { sfx.sink(); haptic('heavy'); } else if (mv.hit) { sfx.boom(); haptic('medium'); } else { sfx.splash(); haptic('light'); }
  };

  // the partner fired: show every shot of their streak on my fleet, one after another
  const seenTheirs = useRef(theirShots.length);
  useEffect(() => {
    const fresh = theirShots.slice(seenTheirs.current);
    seenTheirs.current = theirShots.length;
    seq.current = Math.max(seq.current, match.seq);
    if (!fresh.length) return;
    const timers = fresh.map((s, i) => setTimeout(() => boom(s.c, { hit: s.hit, sunk: s.sunk ? [] : null }, 'me'), i * 450));
    const mv = match.last_move as SeaMove | null;
    if (mv && mv.by === partner.id && typeof mv.c === 'number') {
      const sea = tr().arcade.sea;
      const vars = { name: partner.name, cell: cellName(mv.c) };
      const what = mv.sunk ? fill(sea.firedSank, { ...vars, ship: nameFor(mv.sunk, mine) }) : fill(mv.hit ? sea.firedHit : sea.firedMiss, vars);
      const next = match.status === 'done' ? '' : match.turn === partner.id ? fill(sea.firesAgain, { name: partner.name }) : sea.yourShotNow;
      setNews(next ? `${what} ${next}` : what);
      timers.push(setTimeout(() => setNews(null), 3200));
    }
    return () => timers.forEach(clearTimeout);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [theirShots.length]);

  // after a shot, wait for the server's answer before the next one: a miss hands the turn over
  const waitSeq = useRef<number | null>(null);
  const answered = waitSeq.current === null || match.seq >= waitSeq.current;
  const canFire = myTurn && answered;
  const fire = async (cell: number) => {
    if (!canFire || aiming !== null || myShots.some((s) => s.c === cell)) return;
    setAiming(cell);
    sfx.tap();
    haptic('light');
    waitSeq.current = match.seq + 1;
    const mv = await api.fire(cell);
    seq.current = Math.max(seq.current, match.seq + 1);
    setAiming(null);
    if (!mv) { waitSeq.current = null; return; }
    boom(cell, mv, 'them');
    const sea = tr().arcade.sea;
    const won = !!mv.sunk && (st.sunk?.[me.id] ?? []).length + 1 >= FLEET.length;
    const what = mv.sunk ? fill(sea.youSank, { ship: nameFor(mv.sunk, null) }) : fill(mv.hit ? sea.hitAt : sea.missAt, { cell: cellName(cell) });
    setNews(mv.hit && !won ? `${what} ${sea.fireAgain}` : what);
    setTimeout(() => setNews(null), 2600);
  };

  const done = match.status === 'done';
  const enemySunk = (st.sunk?.[me.id] ?? []).map(shipFromCells);
  const enemyLeft = FLEET.length - enemySunk.length;
  const mySunk = (st.sunk?.[partner.id] ?? []).length;
  return (
    <div className="sea-wrap">
      <div className={`sea-banner hud ${news ? 'on' : ''}`} role="status" aria-live="polite">
        {news ?? (done ? '' : myTurn ? t.arcade.sea.yourShot : fill(t.arcade.sea.aiming, { name: partner.name }))}
      </div>
      <Board label={plural(t.arcade.sea.shipsLeft, enemyLeft)} big
        shots={myShots} sunk={enemySunk} ghosts={done ? theirs ?? [] : []} fx={fx.filter((f) => f.board === 'them')}
        aiming={aiming} onCell={canFire && !done ? fire : undefined} active={canFire && !done} />
      <Board label={fill(t.arcade.sea.afloat, { n: fmtNum(FLEET.length - mySunk) })} ships={mine ?? []} shots={theirShots}
        sunk={(st.sunk?.[partner.id] ?? []).map(shipFromCells)} fx={fx.filter((f) => f.board === 'me')} small />
    </div>
  );
}

// ─── a board ───

function Board({ label, ships = [], ghosts = [], shots, sunk, fx = [], aiming = null, onCell, big, small, active }: {
  label: string; ships?: Ship[]; ghosts?: Ship[]; shots: { c: number; hit: boolean }[]; sunk: Ship[]; fx?: Fx[];
  aiming?: number | null; onCell?: (c: number) => void; big?: boolean; small?: boolean; active?: boolean;
}) {
  const shot = useMemo(() => new Map(shots.map((s) => [s.c, s.hit])), [shots]);
  const sunkCells = useMemo(() => new Set(sunk.flatMap(shipCells)), [sunk]);
  return (
    <div className={`sea-board-wrap ${big ? 'big' : ''} ${small ? 'small' : ''}`}>
      <div className="sea-label hud">{label}</div>
      <div className={`sea-board ${active ? 'active' : ''}`} role="grid" aria-label={label}>
        <div className="sea-cols" aria-hidden="true">{[...COLS].map((c) => <span key={c}>{c}</span>)}</div>
        <div className="sea-rows" aria-hidden="true">{Array.from({ length: SIZE }, (_, i) => <span key={i}>{i + 1}</span>)}</div>
        <div className="sea-grid">
          {ships.map((s, i) => <ShipView key={`s${i}`} s={s} sunk={shipCells(s).every((c) => sunkCells.has(c))} />)}
          {ghosts.filter((g) => !shipCells(g).every((c) => sunkCells.has(c))).map((s, i) => <ShipView key={`g${i}`} s={s} ghost />)}
          {sunk.filter((s) => !ships.some((m) => shipCells(m)[0] === shipCells(s)[0])).map((s, i) => <ShipView key={`k${i}`} s={s} sunk />)}
          {Array.from({ length: SIZE * SIZE }, (_, c) => {
            const h = shot.get(c);
            const state = h === undefined ? '' : h ? (sunkCells.has(c) ? 'sunk' : 'hit') : 'miss';
            return (
              <button key={c} className={`sea-cell ${state} ${aiming === c ? 'aiming' : ''}`} data-cell={c} disabled={!onCell || h !== undefined}
                aria-label={`${cellName(c)}${state ? `, ${tr().arcade.sea.cellState[state]}` : ''}`} onClick={() => onCell?.(c)}>
                {state === 'miss' && <i className="sea-peg" />}
                {(state === 'hit' || state === 'sunk') && <i className="sea-fire" />}
              </button>
            );
          })}
          {fx.map((f) => (
            <span key={f.n} className={`sea-fx ${f.kind}`} style={{ left: `${(f.cell % SIZE) * 10 + 5}%`, top: `${Math.floor(f.cell / SIZE) * 10 + 5}%` }} aria-hidden="true">
              {Array.from({ length: f.kind === 'miss' ? 6 : 10 }, (_, i) => <i key={i} style={{ '--a': `${i * (360 / (f.kind === 'miss' ? 6 : 10))}deg` } as React.CSSProperties} />)}
            </span>
          ))}
        </div>
      </div>
    </div>
  );
}

function ShipView({ s, sunk, ghost, selected, dragging, style }: { s: Ship; sunk?: boolean; ghost?: boolean; selected?: boolean; dragging?: boolean; style?: React.CSSProperties }) {
  return (
    <span className={`sea-ship ${s.dir} len${s.len} ${sunk ? 'sunk' : ''} ${ghost ? 'ghost' : ''} ${selected ? 'selected' : ''} ${dragging ? 'dragging' : ''}`}
      style={{ left: `${s.c * 10}%`, top: `${s.r * 10}%`, width: `${(s.dir === 'h' ? s.len : 1) * 10}%`, height: `${(s.dir === 'v' ? s.len : 1) * 10}%`, ...style }}
      aria-hidden="true" />
  );
}

// ─── placing the fleet ───

function Harbor({ api, onPlaced }: { api: GameApi; onPlaced: (ships: Ship[]) => void }) {
  const t = useT();
  const { match, partner } = api;
  const [ships, setShips] = useState<Ship[]>(() => randomFleet());
  const [sel, setSel] = useState<number | null>(null);
  const [drag, setDrag] = useState<{ i: number; dx: number; dy: number; at: Ship; ok: boolean } | null>(null);
  const [busy, setBusy] = useState(false);
  const grid = useRef<HTMLDivElement>(null);
  const start = useRef<{ i: number; x: number; y: number; gr: number; gc: number; moved: boolean } | null>(null);

  const cellAt = (x: number, y: number) => {
    const r = grid.current!.getBoundingClientRect();
    return { c: Math.floor(((x - r.left) / r.width) * SIZE), r: Math.floor(((y - r.top) / r.height) * SIZE), size: r.width / SIZE };
  };

  const rotate = (i: number) => {
    const s = ships[i];
    const others = ships.filter((_, j) => j !== i);
    const dir = s.dir === 'h' ? 'v' : 'h';
    // turn around its first square; if that doesn't fit, slide it back along the new direction
    for (let k = 0; k < s.len; k++) {
      const t: Ship = dir === 'v' ? { ...s, dir, r: s.r - k } : { ...s, dir, c: s.c - k };
      if (canPlace(t, others)) { setShips(ships.map((x, j) => (j === i ? t : x))); sfx.click(); haptic('light'); return; }
    }
    haptic('fail');
    api.toast(tr().arcade.sea.noRoom, 'info');
  };

  const down = (e: React.PointerEvent, i: number) => {
    e.preventDefault();
    const g = cellAt(e.clientX, e.clientY);
    start.current = { i, x: e.clientX, y: e.clientY, gr: g.r - ships[i].r, gc: g.c - ships[i].c, moved: false };
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const move = (e: React.PointerEvent) => {
    const s0 = start.current;
    if (!s0) return;
    if (!s0.moved && Math.hypot(e.clientX - s0.x, e.clientY - s0.y) < 6) return;
    s0.moved = true;
    const g = cellAt(e.clientX, e.clientY);
    const s = ships[s0.i];
    const at: Ship = { ...s, r: Math.max(0, Math.min(SIZE - (s.dir === 'v' ? s.len : 1), g.r - s0.gr)), c: Math.max(0, Math.min(SIZE - (s.dir === 'h' ? s.len : 1), g.c - s0.gc)) };
    const ok = canPlace(at, ships.filter((_, j) => j !== s0.i));
    if (!drag || drag.at.r !== at.r || drag.at.c !== at.c) haptic('light');
    setDrag({ i: s0.i, dx: 0, dy: 0, at, ok });
  };
  const up = () => {
    const s0 = start.current;
    start.current = null;
    if (!s0) return;
    if (!s0.moved) {
      if (sel === s0.i) rotate(s0.i); else { setSel(s0.i); sfx.tap(); }
      return;
    }
    if (drag?.ok) { setShips(ships.map((x, j) => (j === drag.i ? drag.at : x))); sfx.click(); }
    else haptic('fail');
    setSel(s0.i);
    setDrag(null);
  };

  const go = async () => {
    setBusy(true);
    try {
      await (api.place ? api.place(ships) : backend.seaPlace(match.id, ships));
      sfx.splash();
      haptic('success');
      onPlaced(ships);
      await api.reload();
    } catch (e) {
      api.toast(friendlyError(e), 'bad');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="sea-wrap harbor">
      <div className="sea-note">
        <div className="display" style={{ fontSize: 24 }}>{t.arcade.sea.hide}</div>
        <div className="dim" style={{ fontSize: 14 }}>{fill(t.arcade.sea.harborHint, { name: partner.name })}</div>
      </div>
      <div className="sea-board-wrap big">
        <div className="sea-board">
          <div className="sea-cols" aria-hidden="true">{[...COLS].map((c) => <span key={c}>{c}</span>)}</div>
          <div className="sea-rows" aria-hidden="true">{Array.from({ length: SIZE }, (_, i) => <span key={i}>{i + 1}</span>)}</div>
          <div className="sea-grid" ref={grid} onPointerMove={move} onPointerUp={up} onPointerCancel={() => { start.current = null; setDrag(null); }}>
            {Array.from({ length: SIZE * SIZE }, (_, c) => <span key={c} className="sea-cell" />)}
            {ships.map((s, i) => (
              <span key={i} className="sea-ship-hit" data-ship={i} onPointerDown={(e) => down(e, i)}
                style={{ left: `${s.c * 10}%`, top: `${s.r * 10}%`, width: `${(s.dir === 'h' ? s.len : 1) * 10}%`, height: `${(s.dir === 'v' ? s.len : 1) * 10}%` }}>
                <ShipView s={{ ...s, r: 0, c: 0 }} selected={sel === i} dragging={drag?.i === i} style={{ left: 0, top: 0, width: '100%', height: '100%', opacity: drag?.i === i ? 0.35 : 1 }} />
              </span>
            ))}
            {drag && <ShipView s={drag.at} style={{ outline: `2px solid ${drag.ok ? '#6ff2b2' : '#ff7a8a'}`, zIndex: 5 }} />}
          </div>
        </div>
      </div>
      <div className="sea-actions">
        <button className="btn ghost" onClick={() => { setShips(randomFleet()); setSel(null); sfx.click(); haptic('light'); }}>{t.arcade.sea.shuffle}</button>
        <button className="btn ghost" disabled={sel === null} onClick={() => sel !== null && rotate(sel)}>{t.arcade.sea.turn}</button>
        <button className="btn primary grow" disabled={busy} onClick={() => void go()}>{busy ? t.composer.sending : t.arcade.sea.ready}</button>
      </div>
      {match.status === 'invited' && <div className="dim sea-foot">{fill(t.arcade.sea.notAccepted, { name: partner.name })}</div>}
    </div>
  );
}
