import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { sfx } from '../lib/sound';
import { haptic } from '../lib/haptics';
import type { GameApi } from './Arcade';
import { poolNote, pocketName } from './poolText';
import { L, MAX_SPEED, POCKETS, R, W, aimLine, freeSpot, round, simulate, type Ball, type ShotResult, type Vec } from './pool';
import { groupOf, judge, leftIn, onEight, type Group, type PoolMove, type PoolState } from './poolRules';
import { fill, intl, tr, useT } from '../i18n';

const RAIL = 120; // mm of wooden rail drawn around the cloth
const COLORS: Record<number, string> = {
  0: '#f7f3ea', 1: '#ffd23f', 2: '#3b7bff', 3: '#ff4d5e', 4: '#9b5cff', 5: '#ff8a3d', 6: '#22c47a', 7: '#b0304a', 8: '#15121f',
};
const colorOf = (n: number) => COLORS[n > 8 ? n - 8 : n];

interface Anim { res: ShotResult; t0: number; done: () => void; fired: number }

export function PoolGame({ api }: { api: GameApi }) {
  const t = useT();
  const { match, me, partner, myTurn } = api;
  const st = match.state as PoolState;
  const canvas = useRef<HTMLCanvasElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const [shown, setShown] = useState<{ seq: number; state: PoolState }>({ seq: match.seq, state: st });
  const [aim, setAim] = useState<Vec>({ x: 0, y: -1 });
  const [power, setPower] = useState(0);
  // where the cue hits the cue ball: x is side spin (right +), y is follow (+) or draw (−)
  const [tip, setTip] = useState<Vec>({ x: 0, y: 0 });
  const [call, setCall] = useState<number | null>(null);
  const [cuePos, setCuePos] = useState<Vec | null>(null); // ball in hand: where I put it
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  const anim = useRef<Anim | null>(null);
  const frame = useRef<Float32Array | null>(null);
  const raf = useRef(0);
  const geom = useRef({ s: 0.18, ox: 0, oy: 0, dpr: 1, cw: 0, ch: 0 });
  const dragging = useRef<'aim' | 'cue' | null>(null);

  const balls = useMemo(() => {
    const b = shown.state.balls.map((x) => ({ ...x }));
    if (cuePos) { const c = b.find((x) => x.n === 0); if (c) { c.x = cuePos.x; c.y = cuePos.y; c.in = false; } }
    return b;
  }, [shown, cuePos]);
  const cue = balls.find((b) => b.n === 0 && !b.in) ?? null;
  const animating = !!anim.current || busy;
  const canShoot = myTurn && !animating && match.seq === shown.seq;
  const needCall = canShoot && onEight(shown.state, me.id);
  const ballInHand = canShoot && shown.state.ballInHand;

  // ─── geometry ───
  const layout = useCallback(() => {
    const c = canvas.current, b = box.current;
    if (!c || !b) return;
    const r = b.getBoundingClientRect();
    const dpr = Math.min(3, window.devicePixelRatio || 1);
    const s = Math.min(r.width / (W + 2 * RAIL), r.height / (L + 2 * RAIL));
    const cw = (W + 2 * RAIL) * s, ch = (L + 2 * RAIL) * s;
    c.style.width = `${cw}px`; c.style.height = `${ch}px`;
    c.width = Math.round(cw * dpr); c.height = Math.round(ch * dpr);
    geom.current = { s, ox: RAIL * s, oy: RAIL * s, dpr, cw, ch };
  }, []);
  const toTable = (clientX: number, clientY: number): Vec => {
    const r = canvas.current!.getBoundingClientRect();
    const { s, ox, oy } = geom.current;
    return { x: (clientX - r.left - ox) / s, y: (clientY - r.top - oy) / s };
  };

  // ─── drawing ───
  const draw = useCallback(() => {
    const c = canvas.current;
    if (!c) return;
    const ctx = c.getContext('2d')!;
    const { s, ox, oy, dpr, cw, ch } = geom.current;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, cw, ch);
    // rails
    const rr = 18;
    ctx.fillStyle = '#2a170f';
    roundRect(ctx, 0, 0, cw, ch, rr); ctx.fill();
    const wood = ctx.createLinearGradient(0, 0, cw, 0);
    wood.addColorStop(0, '#4a2a18'); wood.addColorStop(0.5, '#5e3820'); wood.addColorStop(1, '#4a2a18');
    ctx.fillStyle = wood;
    roundRect(ctx, 3, 3, cw - 6, ch - 6, rr - 3); ctx.fill();
    // diamonds
    ctx.fillStyle = '#f1e0c0';
    for (let i = 1; i < 4; i++) { dot(ctx, ox / 2, oy + (L * s * i) / 8, 2); dot(ctx, cw - ox / 2, oy + (L * s * i) / 8, 2); dot(ctx, ox / 2, oy + (L * s * (i + 4)) / 8, 2); dot(ctx, cw - ox / 2, oy + (L * s * (i + 4)) / 8, 2); }
    for (let i = 1; i < 4; i++) { dot(ctx, ox + (W * s * i) / 4, oy / 2, 2); dot(ctx, ox + (W * s * i) / 4, ch - oy / 2, 2); }
    // cloth
    const felt = ctx.createRadialGradient(cw / 2, ch / 2, 10, cw / 2, ch / 2, ch * 0.62);
    felt.addColorStop(0, '#1fb07c'); felt.addColorStop(1, '#0e6e4b');
    ctx.fillStyle = felt;
    ctx.fillRect(ox - 8 * s * 2, oy - 8 * s * 2, W * s + 32 * s, L * s + 32 * s);
    // neon edge
    ctx.strokeStyle = 'rgba(255, 111, 177, 0.55)'; ctx.lineWidth = 1.5;
    ctx.strokeRect(ox - 30 * s, oy - 30 * s, W * s + 60 * s, L * s + 60 * s);
    // head string and foot spot
    ctx.strokeStyle = 'rgba(255,255,255,0.12)'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(ox, oy + L * 0.75 * s); ctx.lineTo(ox + W * s, oy + L * 0.75 * s); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,0.25)'; dot(ctx, ox + (W / 2) * s, oy + L * 0.25 * s, 1.5);
    // pockets
    POCKETS.forEach((p, i) => {
      ctx.fillStyle = '#07050d';
      dot(ctx, ox + p.x * s, oy + p.y * s, p.r * s * 1.05);
      if (needCall) {
        ctx.strokeStyle = call === i ? '#ffd47a' : 'rgba(255, 212, 122, 0.45)';
        ctx.lineWidth = call === i ? 3 : 1.5;
        ctx.beginPath(); ctx.arc(ox + p.x * s, oy + p.y * s, p.r * s * 1.05 + 4, 0, Math.PI * 2); ctx.stroke();
      }
    });
    // balls (from the running animation, or the table at rest)
    const f = frame.current;
    const at: Ball[] = f ? Array.from({ length: f.length / 3 }, (_, i) => ({ n: f[i * 3], x: f[i * 3 + 1], y: f[i * 3 + 2] })) : balls.filter((b) => !b.in);
    // aim guide
    const cb = at.find((b) => b.n === 0);
    if (canShoot && cb && !f) {
      const a = aimLine(balls, cb, aim);
      ctx.setLineDash([4, 5]); ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1.2;
      ctx.beginPath(); ctx.moveTo(ox + cb.x * s, oy + cb.y * s); ctx.lineTo(ox + a.ghost.x * s, oy + a.ghost.y * s); ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(255,255,255,0.75)';
      ctx.beginPath(); ctx.arc(ox + a.ghost.x * s, oy + a.ghost.y * s, R * s, 0, Math.PI * 2); ctx.stroke();
      if (a.objDir && a.hit !== null) {
        const ob = balls.find((b) => b.n === a.hit)!;
        const legal = isLegalTarget(shown.state, me.id, a.hit);
        ctx.strokeStyle = legal ? 'rgba(255, 212, 122, 0.9)' : 'rgba(255, 122, 138, 0.9)';
        ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(ox + ob.x * s, oy + ob.y * s); ctx.lineTo(ox + (ob.x + a.objDir.x * 260) * s, oy + (ob.y + a.objDir.y * 260) * s); ctx.stroke();
        if (a.cueDir) {
          ctx.strokeStyle = 'rgba(255,255,255,0.35)'; ctx.lineWidth = 1.2;
          ctx.beginPath(); ctx.moveTo(ox + a.ghost.x * s, oy + a.ghost.y * s); ctx.lineTo(ox + (a.ghost.x + a.cueDir.x * 180) * s, oy + (a.ghost.y + a.cueDir.y * 180) * s); ctx.stroke();
        }
      }
    }
    for (const b of at) drawBall(ctx, ox + b.x * s, oy + b.y * s, R * s, b.n);
    if (ballInHand && cb && !f) {
      ctx.strokeStyle = 'rgba(111, 227, 232, 0.9)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(ox + cb.x * s, oy + cb.y * s, R * s + 6, 0, Math.PI * 2); ctx.stroke();
    }
    // the cue
    if (canShoot && cb && !f) {
      const back = R + 18 + power * 260;
      const len = 1300;
      const x0 = cb.x - aim.x * back, y0 = cb.y - aim.y * back;
      const x1 = cb.x - aim.x * (back + len), y1 = cb.y - aim.y * (back + len);
      const g = ctx.createLinearGradient(ox + x0 * s, oy + y0 * s, ox + x1 * s, oy + y1 * s);
      g.addColorStop(0, '#e9e2d0'); g.addColorStop(0.02, '#4fd0ff'); g.addColorStop(0.04, '#d8b07a'); g.addColorStop(0.65, '#a0663a'); g.addColorStop(1, '#2a170f');
      ctx.strokeStyle = g; ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(3, 13 * s);
      ctx.beginPath(); ctx.moveTo(ox + x0 * s, oy + y0 * s); ctx.lineTo(ox + x1 * s, oy + y1 * s); ctx.stroke();
      ctx.lineCap = 'butt';
    }
  }, [aim, balls, ballInHand, call, canShoot, me.id, needCall, power, shown.state]);

  useEffect(() => {
    layout(); draw();
    const ro = new ResizeObserver(() => { layout(); draw(); });
    if (box.current) ro.observe(box.current);
    return () => ro.disconnect();
  }, [layout, draw]);

  // ─── playback ───
  const play = useCallback((res: ShotResult, done: () => void) => {
    anim.current = { res, t0: performance.now(), done, fired: 0 };
    const tick = (now: number) => {
      const a = anim.current;
      if (!a) return;
      const t = (now - a.t0) / 1000;
      const i = Math.min(a.res.frames.length - 1, Math.floor(t * 60));
      frame.current = a.res.frames[i];
      while (a.fired < a.res.events.length && a.res.events[a.fired].t <= t) {
        const e = a.res.events[a.fired++];
        if (e.kind === 'clack') sfx.clack(e.v); else if (e.kind === 'cushion') sfx.cushion(e.v); else { sfx.pocket(); haptic('light'); }
      }
      draw();
      if (i >= a.res.frames.length - 1) {
        anim.current = null; frame.current = null; raf.current = 0;
        a.done();
        return;
      }
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  }, [draw]);
  useEffect(() => () => cancelAnimationFrame(raf.current), []);

  // the other phone's shot: play it from the table we were showing, then take the server's table
  useEffect(() => {
    if (match.seq === shown.seq) return;
    const mv = match.last_move as PoolMove | null;
    const next = { seq: match.seq, state: match.state as PoolState };
    if (match.seq === shown.seq + 1 && mv && mv.by === partner.id && typeof mv.vx === 'number' && !anim.current) {
      const start = shown.state.balls.map((b) => (b.n === 0 && mv.place ? { n: 0, x: mv.place.x, y: mv.place.y } : { ...b }));
      sfx.cue(Math.min(1, Math.hypot(mv.vx, mv.vy) / MAX_SPEED));
      play(simulate(start, { vx: mv.vx, vy: mv.vy, spin: mv.spin, side: mv.side ?? 0 }), () => {
        setShown(next);
        const pt = tr().arcade.pool;
        setNote(next.state.ballInHand && match.turn === me.id ? fill(pt.partnerFouled, { name: partner.name, foul: poolNote(mv.note).toLocaleLowerCase(intl()) }) : fill(pt.partnerNote, { name: partner.name, note: poolNote(mv.note) }));
      });
    } else if (!anim.current) {
      setShown(next);
    }
  }, [match, me.id, partner.id, partner.name, play, shown]);

  // a sensible first aim: at the nearest ball you may hit
  useEffect(() => {
    if (!canShoot || !cue) return;
    const targets = balls.filter((b) => !b.in && b.n !== 0 && isLegalTarget(shown.state, me.id, b.n));
    const t = targets.sort((a, b) => (a.x - cue.x) ** 2 + (a.y - cue.y) ** 2 - ((b.x - cue.x) ** 2 + (b.y - cue.y) ** 2))[0];
    if (t) { const d = Math.hypot(t.x - cue.x, t.y - cue.y) || 1; setAim({ x: (t.x - cue.x) / d, y: (t.y - cue.y) / d }); }
    setCuePos(null); setCall(null); setPower(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canShoot, shown.seq]);

  useEffect(() => { if (!note) return; const t = setTimeout(() => setNote(null), 3500); return () => clearTimeout(t); }, [note]);

  // ─── input on the table ───
  const onDown = (e: React.PointerEvent) => {
    if (!canShoot || !cue) return;
    const p = toTable(e.clientX, e.clientY);
    const { s } = geom.current;
    if (needCall) {
      const hit = POCKETS.findIndex((q) => Math.hypot(q.x - p.x, q.y - p.y) < q.r + 26 / s);
      if (hit >= 0) { setCall(hit); setNote(null); sfx.click(); haptic('light'); return; }
    }
    if (ballInHand && Math.hypot(p.x - cue.x, p.y - cue.y) < R + 30 / s) {
      dragging.current = 'cue';
    } else {
      dragging.current = 'aim';
      aimAt(p);
    }
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
  };
  const aimAt = (p: Vec) => {
    if (!cue) return;
    const dx = p.x - cue.x, dy = p.y - cue.y;
    const d = Math.hypot(dx, dy);
    if (d > 5) setAim({ x: dx / d, y: dy / d });
  };
  const onMove = (e: React.PointerEvent) => {
    if (!dragging.current) return;
    const p = toTable(e.clientX, e.clientY);
    if (dragging.current === 'aim') aimAt(p);
    else {
      const x = Math.max(R, Math.min(W - R, p.x)), y = Math.max(R, Math.min(L - R, p.y));
      if (freeSpot(shown.state.balls, x, y, 0)) setCuePos({ x: round(x), y: round(y) });
    }
  };
  const onUp = () => { dragging.current = null; };

  // fine aim: drag along the strip to turn the cue a little
  const fine = useRef<{ x: number } | null>(null);
  const turn = (rad: number) => setAim((a) => { const c = Math.cos(rad), s = Math.sin(rad); return { x: a.x * c - a.y * s, y: a.x * s + a.y * c }; });

  // power: pull down on the bar, let go to shoot
  const pull = useRef<{ y: number; h: number } | null>(null);
  const onPowerDown = (e: React.PointerEvent) => {
    if (!canShoot || (needCall && call === null)) { if (needCall && call === null) setNote(tr().arcade.pool.callFirst); return; }
    const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
    pull.current = { y: r.top, h: r.height };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
    setPower(Math.max(0, Math.min(1, (e.clientY - r.top) / r.height)));
  };
  const onPowerMove = (e: React.PointerEvent) => {
    if (!pull.current) return;
    const p = Math.max(0, Math.min(1, (e.clientY - pull.current.y) / pull.current.h));
    if (Math.floor(p * 10) !== Math.floor(power * 10)) haptic('light');
    setPower(p);
  };
  const onPowerUp = () => {
    if (!pull.current) return;
    pull.current = null;
    if (power < 0.04) { setPower(0); return; }
    void shoot(power);
  };

  const shoot = async (pw: number) => {
    if (!cue) return;
    const speed = 250 + Math.pow(pw, 1.6) * (MAX_SPEED - 250); // fine control low down, a full break at the top
    const vx = round(aim.x * speed), vy = round(aim.y * speed);
    const start = balls.map((b) => ({ ...b }));
    const before = shown;
    const res = simulate(start, { vx, vy, spin: tip.y, side: tip.x });
    const j = judge(shown.state, { shooter: me.id, other: partner.id, firstHit: res.firstHit, pocketed: res.pocketed, railAfterContact: res.railAfterContact, balls: res.balls, call });
    const mv: PoolMove = { by: me.id, place: shown.state.ballInHand && cuePos ? cuePos : null, vx, vy, spin: tip.y, side: tip.x, call, note: j.note };
    setBusy(true);
    setPower(0);
    sfx.cue(pw);
    haptic('medium');
    play(res, async () => {
      const pt = tr().arcade.pool;
      setNote(j.foul ? fill(pt.foulYou, { foul: poolNote(j.foul), name: partner.name }) : j.winner ? '' : j.next === me.id ? fill(pt.shootAgain, { note: poolNote(j.note) }) : poolNote(j.note));
      setShown({ seq: before.seq, state: j.state });
      const ok = await api.move(mv, j.state, j.next, j.winner);
      setShown(ok ? { seq: before.seq + 1, state: j.state } : before);
      setBusy(false);
    });
  };

  // the spin pad: touch where on the cue ball to hit it
  const tipPad = useRef<HTMLSpanElement>(null);
  const tipAt = (e: React.PointerEvent) => {
    const r = tipPad.current?.getBoundingClientRect();
    if (!r) return;
    let x = ((e.clientX - r.left) / r.width - 0.5) * 2, y = -((e.clientY - r.top) / r.height - 0.5) * 2;
    const d = Math.hypot(x, y);
    if (d > 1) { x /= d; y /= d; }
    if (d < 0.2) { x = 0; y = 0; }
    const next = { x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 };
    if (Math.round(next.x * 3) !== Math.round(tip.x * 3) || Math.round(next.y * 3) !== Math.round(tip.y * 3)) { sfx.click(); haptic('light'); }
    setTip(next);
  };
  const tipName = (v: Vec) => {
    const vg = tr().vgame;
    const top = v.y > 0.3 ? pt.follow : v.y < -0.3 ? pt.draw : '';
    const side = v.x > 0.3 ? vg.english.right : v.x < -0.3 ? vg.english.left : '';
    return [top, side].filter(Boolean).join(' · ') || pt.centre;
  };

  useEffect(() => { if (!anim.current) draw(); }, [draw]);

  // ─── the HUD ───
  const g: Record<string, Group | undefined> = shown.state.groups;
  const chip = (uid: string, name: string) => {
    const grp = g[uid];
    const left = grp ? leftIn(shown.state.balls, grp) : null;
    const active = match.status === 'active' && match.turn === uid;
    return (
      <div className={`pool-chip ${active ? 'on' : ''}`} data-player={uid === me.id ? 'me' : 'them'}>
        <span className="hud pool-chip-name">{name}</span>
        <span className="pool-chip-balls" aria-label={grp ? fill(t.arcade.pool.groupLeft, { group: t.arcade.pool.groups[grp], n: left ?? 0 }) : t.arcade.pool.openTable}>
          {grp ? Array.from({ length: 7 }, (_, i) => {
            const n = grp === 'solids' ? i + 1 : i + 9;
            const down = shown.state.balls.find((b) => b.n === n)?.in;
            return <i key={n} className={`pb ${grp} ${down ? 'down' : ''}`} style={{ '--c': colorOf(n) } as React.CSSProperties} />;
          }) : <span className="dim">{shown.state.broken ? t.arcade.pool.openTable : t.arcade.pool.toBreak}</span>}
        </span>
      </div>
    );
  };
  const pt = t.arcade.pool;
  const prompt = !match.status || match.status !== 'active' ? '' : animating ? '' : !myTurn ? fill(pt.lining, { name: partner.name })
    : needCall && call === null ? pt.onEight
    : ballInHand && !cuePos ? pt.ballInHand
    : !shown.state.broken ? pt.breakHint
    : needCall ? fill(pt.calling, { pocket: pocketName(call!) }) : pt.aimHint;

  return (
    <div className="pool-wrap">
      <div className="pool-hud">{chip(me.id, t.common.you)}{chip(partner.id, partner.name)}</div>
      <div className={`pool-note hud ${note ? 'on' : ''}`} role="status" aria-live="polite">{note ?? prompt}</div>
      <div className="pool-main">
        <div className="pool-table" ref={box}>
          <canvas ref={canvas} className="pool-canvas" data-testid="pool-canvas"
            onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp} onPointerCancel={onUp} />
        </div>
        <div className={`pool-power ${canShoot ? '' : 'off'}`} onPointerDown={onPowerDown} onPointerMove={onPowerMove} onPointerUp={onPowerUp} onPointerCancel={onPowerUp}
          role="slider" aria-label={pt.powerAria} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(power * 100)} tabIndex={0}
          onKeyDown={(e) => { if (!canShoot) return; if (e.key === 'ArrowDown') setPower((p) => Math.min(1, p + 0.05)); if (e.key === 'ArrowUp') setPower((p) => Math.max(0, p - 0.05)); if (e.key === 'Enter' && power > 0.04) void shoot(power); }}>
          <div className="pool-power-fill" style={{ height: `${power * 100}%` }} />
          <div className="pool-power-cue" style={{ transform: `translateY(${power * 100}%)` }} />
          <span className="hud pool-power-label">{power > 0 ? `${Math.round(power * 100)}` : pt.pull}</span>
        </div>
      </div>
      <div className="pool-tools">
        <div className={`pool-spin ${canShoot ? '' : 'off'}`} role="group" aria-label={fill(pt.spinAria, { spin: tipName(tip).toLocaleLowerCase(intl()) })}
          onPointerDown={(e) => { if (!canShoot) return; tipAt(e); (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); }}
          onPointerMove={(e) => { if (e.buttons) tipAt(e); }}>
          <span className="pool-spin-ball" ref={tipPad}><i style={{ left: `${50 + tip.x * 32}%`, top: `${50 - tip.y * 32}%` }} /></span>
          <span className="hud">{tipName(tip)}</span>
        </div>
        <div className={`pool-fine ${canShoot ? '' : 'off'}`} aria-label={pt.fineAria}
          onPointerDown={(e) => { if (!canShoot) return; fine.current = { x: e.clientX }; (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); }}
          onPointerMove={(e) => { if (!fine.current) return; const dx = e.clientX - fine.current.x; fine.current.x = e.clientX; turn(dx * 0.0018); }}
          onPointerUp={() => { fine.current = null; }} onPointerCancel={() => { fine.current = null; }}>
          <span className="hud">{pt.fine}</span>
          <div className="pool-fine-ticks" style={{ backgroundPositionX: `${Math.atan2(aim.y, aim.x) * 300}px` }} />
        </div>
      </div>
    </div>
  );
}

function isLegalTarget(st: PoolState, uid: string, n: number): boolean {
  if (!st.broken) return true;
  if (st.open) return n !== 8;
  if (onEight(st, uid)) return n === 8;
  return groupOf(n) === st.groups[uid];
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number) { ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill(); }
function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath(); ctx.moveTo(x + r, y); ctx.arcTo(x + w, y, x + w, y + h, r); ctx.arcTo(x + w, y + h, x, y + h, r); ctx.arcTo(x, y + h, x, y, r); ctx.arcTo(x, y, x + w, y, r); ctx.closePath();
}

function drawBall(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, n: number) {
  ctx.fillStyle = 'rgba(0,0,0,0.35)';
  dot(ctx, x + r * 0.25, y + r * 0.3, r);
  const base = colorOf(n);
  if (n > 8) {
    ctx.fillStyle = '#f7f3ea'; dot(ctx, x, y, r);
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.clip();
    ctx.fillStyle = base; ctx.fillRect(x - r, y - r * 0.55, r * 2, r * 1.1);
    ctx.restore();
  } else {
    ctx.fillStyle = base; dot(ctx, x, y, r);
  }
  if (n !== 0 && r > 6) {
    ctx.fillStyle = '#f7f3ea'; dot(ctx, x, y, r * 0.42);
    ctx.fillStyle = '#15121f'; ctx.font = `700 ${Math.round(r * 0.62)}px Barlow, sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(n), x, y + 0.5);
  }
  const shine = ctx.createRadialGradient(x - r * 0.4, y - r * 0.45, 0, x - r * 0.4, y - r * 0.45, r * 1.1);
  shine.addColorStop(0, 'rgba(255,255,255,0.75)'); shine.addColorStop(0.25, 'rgba(255,255,255,0.12)'); shine.addColorStop(1, 'rgba(0,0,0,0.25)');
  ctx.fillStyle = shine; dot(ctx, x, y, r);
}
