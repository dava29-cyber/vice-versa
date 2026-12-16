import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../store';
import { backend } from '../backend';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { confirmAsk } from '../components/Confirm';
import { usePhotoUrl } from '../components/Photo';
import { useBusy } from '../lib/useBusy';
import { sfx } from '../lib/sound';
import { ROOM_ITEMS, SLOTS, canBuy, roomLayout, slotName, unlockStatus, type RoomItemDef, type Slot } from '../game/room';
import { achievementsFor } from '../game/achievements';
import { dayKey, daysTogether, playerIds, playerTotals } from '../game/stats';
import { framePhoto, memoryTimeline } from '../game/memories';
import { itemTitle } from './Memories';
import { savingsTotal } from '../game/savings';
import { formatCash } from '../game/progression';
import { formatMoney } from '../game/money';
import { SLOT_ANCHOR, buildRoom, itemThumb, renderRoom, timeOfDay, type RoomState, type TimeOfDay } from '../art/safehouse3d';
import type { Rendered } from '../art/voxel';
import type { World } from '../game/types';
import { fill, intl, plural, pushText, tr, useT } from '../i18n';
import { capFirst, fmtClock, fmtNum, fmtShortDay } from '../i18n/format';

const HINT_KEY = 'vv-safehouse-hint';
const T = 6;
type Fixed = 'window' | 'trophies' | 'photo' | 'calendar';
const FIXED: Record<Fixed, [number, number, number]> = { window: [1, 6, 7], trophies: [12.5, 3, 6.5], photo: [2, 27.5, 10], calendar: [2, 13.5, 7.5] };

type Caption = { title: string; text: string; slot?: Slot };

/** The couple's shared flat as a voxel diorama: drag, pinch, turn it around, tap things. */
export function Safehouse() {
  const t = useT();
  const s = useStore();
  const { world, session, me, partner } = s;
  const uid = session?.userId ?? '';
  const [decorating, setDecorating] = useState(false);
  const [shop, setShop] = useState<Slot | 'all' | null>(null);
  const [caption, setCaption] = useState<Caption | null>(null);
  const [lightsOn, setLights] = useState(true);
  const [tvOn, setTv] = useState(true);
  const [musicOn, setMusic] = useState(false);
  const [rot, setRot] = useState(0);
  const [ping, setPing] = useState<{ x: number; y: number; n: number } | null>(null);
  // The safehouse is always after dark, like the concept; the real New York time shows in the window caption.
  const tod: TimeOfDay = 'night';
  const realTod = useMemo(() => timeOfDay(), []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !shop) s.openSafehouse(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [shop, s]);

  const layout = world ? roomLayout(world) : null;
  const ids = world ? playerIds(world) : [];
  const trophies = world ? ids.reduce((n, id) => n + achievementsFor(world, id).filter((a) => a.unlocked).length, 0) : 0;
  // the frame: the photo the couple picked in Memories, else the latest memory with a photo
  const today = dayKey(Date.now());
  const timeline = useMemo(() => (world ? memoryTimeline(world, today) : []), [world, today]);
  const framed = world ? framePhoto(world, timeline) : null;
  const memory = framed ? timeline.find((i) => i.photos.includes(framed)) ?? null : null;
  const photo = useImage(usePhotoUrl(framed));

  const keys = layout ? SLOTS.map((sl) => layout[sl]?.key ?? '').join(',') : '';
  const st: RoomState = { tod, lightsOn, tvOn, musicOn, trophies };
  const scene = useMemo(() => {
    const l: Partial<Record<Slot, string | null>> = {};
    keys.split(',').forEach((k, i) => { l[SLOTS[i]] = k || null; });
    return buildRoom(l, st);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keys, tod, lightsOn, tvOn, musicOn, trophies]);
  const view = useMemo(() => renderRoom(scene, st, rot, T, photo), [scene, rot, photo]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!world || !me || !layout) return null;
  const cash = playerTotals(world, uid).cash;
  const boughtBy = (key: string) => {
    const r = world.room.find((x) => x.item_key === key);
    return r ? world.profiles.find((p) => p.id === r.bought_by)?.name : undefined;
  };

  const tapFixed = (what: Fixed) => {
    sfx.tap();
    if (what === 'window') {
      const ny = new Intl.DateTimeFormat('en-GB', { timeZone: 'America/New_York', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date());
      setCaption({ title: t.room.view, text: `${fill(t.room.inNY, { time: fmtClock(ny) })} ${realTod === 'night' ? t.room.night : realTod === 'sunset' ? t.room.sunset : realTod === 'dawn' ? t.room.dawn : t.room.day}` });
    } else if (what === 'trophies') {
      setCaption({ title: t.room.trophyShelf, text: trophies ? plural(t.room.trophies, trophies) : t.room.trophiesEmpty });
    } else if (what === 'photo') {
      setCaption({
        title: world.crew.frame_photo ? t.memories.framed : t.room.latestMemory,
        text: memory ? fill(t.room.memoryText, { title: itemTitle(memory, t), date: fmtShortDay(memory.day) }) : framed ? t.memories.framed : t.room.memoryEmpty,
      });
    } else {
      const d = daysTogether(world.crew.started_on);
      setCaption({ title: t.jobs.calendar, text: d != null ? fill(t.room.dayTogether, { n: fmtNum(d) }) : t.room.addDay });
    }
  };

  const tapItem = (def: RoomItemDef) => {
    if (decorating) { setShop(def.slot); return; }
    const by = boughtBy(def.key);
    const credit = by ? ` ${fill(t.room.boughtBy, { name: by })}.` : '';
    if (def.slot === 'light') { sfx.click(); setLights((l) => !l); setCaption({ title: def.name, text: `${lightsOn ? t.room.lightsOff : t.room.lightsOn}${credit}`, slot: def.slot }); return; }
    if (def.slot === 'tv') { sfx.click(); setTv((on) => !on); setCaption({ title: def.name, text: `${tvOn ? t.room.tvOff : def.key === 'tv_box' ? t.room.tvBox : t.room.tvOn} ${def.blurb}${credit}`, slot: def.slot }); return; }
    if (def.slot === 'music') {
      if (!musicOn) { sfx.record(); setMusic(true); setTimeout(() => setMusic(false), 3600); }
      setCaption({ title: def.name, text: `${t.room.nowPlaying}${credit}`, slot: def.slot });
      return;
    }
    sfx.tap();
    // the arcade machines open the arcade; the pool table racks up a game of 8-Ball
    if (def.slot === 'arcade') { s.openArcade({ view: 'hub' }); return; }
    if (def.key === 'pool_table') { s.openArcade({ view: 'start', game: 'pool' }); return; }
    if (def.slot === 'safe') { setCaption({ title: def.name, text: `${fill(t.room.savedTogether, { amt: formatMoney(savingsTotal(world.savings)) })}${credit}`, slot: def.slot }); return; }
    setCaption({ title: def.name, text: `${def.blurb}${credit}`, slot: def.slot });
  };

  const tapOwner = (owner: string | undefined) => {
    if (!owner) { setCaption(null); return; }
    if (owner in FIXED) { if (!decorating) tapFixed(owner as Fixed); return; }
    const def = layout[owner as Slot];
    if (def) tapItem(def);
  };

  const at = (p: [number, number, number]) => {
    const [x, y] = view.toCanvas(...p);
    return { left: `${(x / view.W) * 100}%`, top: `${(y / view.H) * 100}%` };
  };
  const hintSeen = (() => { try { return !!localStorage.getItem(HINT_KEY); } catch { return true; } })();
  const things = [
    ...SLOTS.filter((sl) => layout[sl]).map((sl) => ({ id: sl, key: layout[sl]!.key, label: layout[sl]!.name, p: SLOT_ANCHOR[sl] })),
    ...(Object.keys(FIXED) as Fixed[]).map((f) => ({ id: f, key: f, label: { window: t.room.window, trophies: t.room.trophyShelf, photo: t.room.latestMemory, calendar: t.jobs.calendar }[f], p: FIXED[f] })),
  ];

  return (
    <div className="safehouse" role="dialog" aria-modal="true" aria-label={t.map.safehouse}>
      <div className="safehouse-top">
        <button className="icon-btn" aria-label={t.common.back} onClick={() => s.openSafehouse(false)}><Icon name="chevron" style={{ transform: 'rotate(180deg)' }} /></button>
        <div className="grow">
          <div className="display safehouse-title">{t.map.safehouse}</div>
          <div className="hud dim" style={{ fontSize: 12 }}>{me.name}{partner ? ` & ${partner.name}` : ''} · {world.crew.name}</div>
        </div>
        <span className="cash safehouse-cash" aria-label={t.room.cashAria}>{formatCash(cash)}</span>
      </div>

      <RoomView view={view} tod={tod} showHint={!hintSeen}
        onFirstMove={() => { try { localStorage.setItem(HINT_KEY, '1'); } catch { /* fine */ } }}
        onTap={(owner, x, y) => { setPing({ x, y, n: (ping?.n ?? 0) + 1 }); tapOwner(owner); }}
        overlay={<>
          {ping && <span key={ping.n} className="room-ping" style={{ left: `${(ping.x / view.W) * 100}%`, top: `${(ping.y / view.H) * 100}%` }} aria-hidden="true" />}
          {decorating && SLOTS.filter((sl) => !layout[sl]).map((sl) => (
            <button key={sl} className="room-marker" style={at(SLOT_ANCHOR[sl])} data-slot={sl} aria-label={fill(t.room.addSlot, { slot: slotName(sl) })}
              onClick={(e) => { e.stopPropagation(); sfx.tap(); setShop(sl); }}>+</button>
          ))}
        </>}>
        <div className="room-turn">
          <button className="icon-btn sm" aria-label={t.room.turnLeft} onClick={() => { sfx.click(); setRot((r) => (r + 3) % 4); }}><Icon name="chevron" size={16} style={{ transform: 'rotate(180deg)' }} /></button>
          <button className="icon-btn sm" aria-label={t.room.turnRight} onClick={() => { sfx.click(); setRot((r) => (r + 1) % 4); }}><Icon name="chevron" size={16} /></button>
        </div>
      </RoomView>

      {/* the same things as a list, for screen readers and keyboards */}
      <ul className="sr-only" aria-label={t.room.inSafehouse}>
        {things.map((t) => {
          const p = at(t.p);
          return <li key={t.id}><button data-item={t.key} data-at={`${p.left},${p.top}`} onClick={() => tapOwner(t.id)}>{t.label}</button></li>;
        })}
      </ul>

      {caption && !decorating && (
        <div className="safehouse-caption panel" role="status">
          <div className="grow">
            <div className="hud" style={{ fontSize: 16, color: '#fff' }}>{caption.title}</div>
            <div className="dim" style={{ fontSize: 14 }}>{caption.text}</div>
          </div>
          {caption.slot && <button className="btn sm ghost" onClick={() => { setShop(caption.slot!); setCaption(null); }}>{t.room.change}</button>}
          <button className="icon-btn sm" aria-label={t.common.close} onClick={() => setCaption(null)}><Icon name="x" size={16} /></button>
        </div>
      )}

      <div className="safehouse-bottom">
        {decorating ? (
          <>
            <div className="hud dim grow" style={{ fontSize: 13 }}>{t.room.decorateHint}</div>
            <button className="btn primary" onClick={() => setDecorating(false)}>{t.common.done}</button>
          </>
        ) : (
          <>
            <button className="btn ghost grow" onClick={() => { sfx.tap(); setCaption(null); setDecorating(true); }}><Icon name="edit" size={16} /> {t.room.decorate}</button>
            <button className="btn primary grow" onClick={() => { sfx.tap(); setShop('all'); }}><Icon name="cash" size={16} /> {t.room.shopBtn}</button>
          </>
        )}
      </div>

      {shop && <RoomShop world={world} uid={uid} slot={shop} onClose={() => setShop(null)} />}
    </div>
  );
}

/** Loads a picture so it can be painted onto the wall. */
function useImage(url: string | null): HTMLImageElement | null {
  const [img, setImg] = useState<HTMLImageElement | null>(null);
  useEffect(() => {
    if (!url) { setImg(null); return; }
    let live = true;
    const i = new Image();
    i.onload = () => { if (live) setImg(i); };
    i.src = url;
    return () => { live = false; };
  }, [url]);
  return img;
}

/** A still of the whole flat, for the card on the Phone screen. */
export function RoomPreview({ world }: { world: World }) {
  const layout = roomLayout(world);
  const keys = SLOTS.map((sl) => layout[sl]?.key ?? '').join(',');
  const url = useMemo(() => {
    const l: Partial<Record<Slot, string | null>> = {};
    keys.split(',').forEach((k, i) => { l[SLOTS[i]] = k || null; });
    const st: RoomState = { tod: 'night', lightsOn: true, tvOn: false, musicOn: false, trophies: 0 };
    return renderRoom(buildRoom(l, st), st, 0, 2).canvas.toDataURL();
  }, [keys]);
  return <img className="room-preview" src={url} alt="" aria-hidden="true" />;
}

// ─── the city behind the flat ───

function Skyline({ tod }: { tod: TimeOfDay }) {
  const url = useMemo(() => {
    const W = 180, H = 320;
    const c = document.createElement('canvas'); c.width = W; c.height = H;
    const ctx = c.getContext('2d')!;
    const sky = { night: ['#0d0920', '#24124a', '#5a1f5e'], sunset: ['#3b2457', '#c4507e', '#ffb36b'], dawn: ['#5a4a86', '#c9a7e0', '#ffd1a8'], day: ['#5aa8e8', '#9fd2f5', '#e2f2ff'] }[tod];
    const g = ctx.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, sky[0]); g.addColorStop(0.6, sky[1]); g.addColorStop(1, sky[2]);
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    const rnd = (i: number) => { const x = Math.sin(i * 127.1) * 43758.5453; return x - Math.floor(x); };
    if (tod === 'night') for (let i = 0; i < 50; i++) { ctx.fillStyle = `rgba(255,247,214,${0.3 + rnd(i) * 0.5})`; ctx.fillRect(Math.floor(rnd(i + 1) * W), Math.floor(rnd(i + 2) * H * 0.5), 1, 1); }
    const night = tod === 'night' || tod === 'sunset';
    let x = 0, i = 0;
    while (x < W) {
      const w = 8 + Math.floor(rnd(i * 3) * 14), top = Math.floor(H * (0.5 + rnd(i * 5) * 0.28));
      ctx.fillStyle = night ? (i % 2 ? '#1a1236' : '#150f2d') : (i % 2 ? '#7f93b8' : '#6f84ab');
      ctx.fillRect(x, top, w, H - top);
      for (let wy = top + 3; wy < H; wy += 4) for (let wx = x + 2; wx < x + w - 1; wx += 3)
        if (rnd(wx * 13 + wy * 7) > (night ? 0.7 : 0.85)) { ctx.fillStyle = night ? (rnd(wx + wy) > 0.85 ? '#ff5fa2' : '#ffd76a') : '#cfe3ff'; ctx.fillRect(wx, wy, 1, 1); }
      x += w + 1; i++;
    }
    return c.toDataURL();
  }, [tod]);
  return <img className="room-skyline" src={url} alt="" aria-hidden="true" />;
}

// ─── drag, pinch, double-tap, tap ───

const MAX_ZOOM = 4;
const START_ZOOM = 1.35;

function RoomView({ view, tod, children, overlay, onFirstMove, onTap, showHint }: {
  view: Rendered; tod: TimeOfDay; children?: ReactNode; overlay?: ReactNode; showHint: boolean;
  onFirstMove: () => void; onTap: (owner: string | undefined, x: number, y: number) => void;
}) {
  const box = useRef<HTMLDivElement>(null);
  const layer = useRef<HTMLDivElement>(null);
  const holder = useRef<HTMLDivElement>(null);
  const v = useRef({ x: 0, y: 0, z: 1, base: 1, w: 0, h: 0, W: view.W, H: view.H });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x0: number; y0: number; z0: number; sx: number; sy: number; d0: number; moved: number } | null>(null);
  const vel = useRef({ vx: 0, vy: 0, t: 0, x: 0, y: 0 });
  const anim = useRef(0);
  const [hint, setHint] = useState(showHint);

  const apply = () => {
    const s = v.current;
    const cw = s.W * s.base * s.z, ch = s.H * s.base * s.z;
    // keep at least a third of the room in view
    s.x = cw <= s.w ? (s.w - cw) / 2 : Math.min(s.w * 0.33, Math.max(s.w * 0.67 - cw, s.x));
    s.y = ch <= s.h ? (s.h - ch) / 2 : Math.min(s.h * 0.33, Math.max(s.h * 0.67 - ch, s.y));
    const el = layer.current;
    if (!el) return;
    el.style.width = `${cw}px`;
    el.style.height = `${ch}px`;
    el.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px)`;
  };

  // show the newly drawn room
  useEffect(() => {
    holder.current?.replaceChildren(view.canvas);
    view.canvas.className = 'room-canvas';
    view.canvas.setAttribute('role', 'img');
    view.canvas.setAttribute('aria-label', tr().room.canvasAria);
    const s = v.current;
    if (s.W !== view.W || s.H !== view.H) { s.W = view.W; s.H = view.H; apply(); }
  }, [view]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = () => {
      const s = v.current;
      const r = el.getBoundingClientRect();
      const cx = s.w ? (s.w / 2 - s.x) / (s.base * s.z) : s.W / 2;
      const cy = s.h ? (s.h / 2 - s.y) / (s.base * s.z) : s.H / 2;
      s.w = r.width; s.h = r.height;
      s.base = Math.min(r.width / s.W, r.height / s.H) * 0.98;
      s.x = s.w / 2 - cx * s.base * s.z;
      s.y = s.h / 2 - cy * s.base * s.z;
      apply();
    };
    v.current.z = START_ZOOM;
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(anim.current); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const zoomAt = (z: number, px: number, py: number) => {
    const s = v.current;
    const nz = Math.min(MAX_ZOOM, Math.max(1, z));
    s.x = px - (px - s.x) * (nz / s.z);
    s.y = py - (py - s.y) * (nz / s.z);
    s.z = nz;
    apply();
  };
  const local = (e: { clientX: number; clientY: number }) => {
    const r = box.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };
  const start = () => {
    const pts = [...pointers.current.values()];
    const s = v.current;
    const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
    gesture.current = { x0: s.x, y0: s.y, z0: s.z, sx: mx, sy: my, moved: gesture.current?.moved ?? 0, d0: pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0 };
  };
  const lastTap = useRef(0);

  return (
    <div ref={box} className="room-view"
      onPointerDown={(e) => {
        if ((e.target as HTMLElement).closest('button')) return;
        cancelAnimationFrame(anim.current);
        if (pointers.current.size === 0) gesture.current = null;
        pointers.current.set(e.pointerId, local(e));
        start();
        vel.current = { vx: 0, vy: 0, t: performance.now(), x: v.current.x, y: v.current.y };
      }}
      onPointerMove={(e) => {
        if (!pointers.current.has(e.pointerId) || !gesture.current) return;
        pointers.current.set(e.pointerId, local(e));
        const g = gesture.current, s = v.current;
        const pts = [...pointers.current.values()];
        const mx = pts.reduce((a, p) => a + p.x, 0) / pts.length, my = pts.reduce((a, p) => a + p.y, 0) / pts.length;
        g.moved = Math.max(g.moved, Math.hypot(mx - g.sx, my - g.sy));
        if (pts.length > 1 && g.d0 > 0) {
          const d = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
          s.x = g.x0; s.y = g.y0; s.z = g.z0;
          zoomAt(g.z0 * (d / g.d0), g.sx, g.sy);
          s.x += mx - g.sx; s.y += my - g.sy;
          apply();
          g.moved = Math.max(g.moved, 20);
        } else {
          s.x = g.x0 + (mx - g.sx); s.y = g.y0 + (my - g.sy);
          apply();
        }
        const now = performance.now(), dt = Math.max(1, now - vel.current.t);
        vel.current = { vx: (s.x - vel.current.x) / dt, vy: (s.y - vel.current.y) / dt, t: now, x: s.x, y: s.y };
        if (g.moved > 8 && !(e.currentTarget as HTMLElement).hasPointerCapture?.(e.pointerId)) {
          try { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); } catch { /* gone already */ }
        }
        if (g.moved > 8 && hint) { setHint(false); onFirstMove(); }
      }}
      onPointerUp={(e) => {
        if (!pointers.current.has(e.pointerId)) return;
        const p = local(e);
        pointers.current.delete(e.pointerId);
        const g = gesture.current;
        if (pointers.current.size > 0) { start(); return; }
        if (!g) return;
        if (g.moved > 8) {
          let { vx, vy } = vel.current;
          if (performance.now() - vel.current.t > 80) { vx = 0; vy = 0; }
          const step = () => {
            vx *= 0.92; vy *= 0.92;
            if (Math.abs(vx) < 0.02 && Math.abs(vy) < 0.02) return;
            v.current.x += vx * 16; v.current.y += vy * 16;
            apply();
            anim.current = requestAnimationFrame(step);
          };
          if (!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) anim.current = requestAnimationFrame(step);
          return;
        }
        // a tap: a second one quickly after zooms, otherwise it picks what is under the finger
        const s = v.current;
        const now = performance.now();
        if (now - lastTap.current < 280) { lastTap.current = 0; zoomAt(s.z > 1.5 ? 1 : 2.4, p.x, p.y); return; }
        lastTap.current = now;
        const cx = (p.x - s.x) / (s.base * s.z), cy = (p.y - s.y) / (s.base * s.z);
        onTap(view.pick(cx, cy), cx, cy);
      }}
      onPointerCancel={(e) => { pointers.current.delete(e.pointerId); }}
      onWheel={(e) => { const p = local(e); if (e.ctrlKey) zoomAt(v.current.z * (1 - e.deltaY / 200), p.x, p.y); else { v.current.x -= e.deltaX; v.current.y -= e.deltaY; apply(); } }}>
      <Skyline tod={tod} />
      <div ref={layer} className="room-layer">
        <div ref={holder} className="room-holder" />
        {overlay}
      </div>
      {children}
      {hint && <div className="room-hint hud" aria-hidden="true">{tr().room.roomHint}</div>}
    </div>
  );
}

// ─── the shop ───

function RoomShop({ world, uid, slot, onClose }: { world: World; uid: string; slot: Slot | 'all'; onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const [, guard] = useBusy();
  const [filter, setFilter] = useState<Slot | 'all'>(slot);
  const layout = roomLayout(world);
  const owned = new Map(world.room.map((r) => [r.item_key, r]));
  const cash = playerTotals(world, uid).cash;
  const slots = filter === 'all' ? SLOTS : [filter];
  const partnerId = playerIds(world).find((id) => id !== uid);

  const buy = (def: RoomItemDef) => guard(async () => {
    if (!(await confirmAsk({ title: fill(t.room.buyTitle, { item: def.name.toLocaleLowerCase(intl()) }), body: fill(t.room.buyBody, { amt: formatCash(def.price) }), ok: t.phone.buy, tone: 'primary' }))) return;
    const ok = await s.run(async () => { await backend.buyRoomItem(def.key); return true; }, fill(t.room.delivered, { item: def.name }));
    if (!ok) return;
    sfx.cash();
    // in the partner's language: "{name} got the record player" · "Проигрыватель уже в убежище (Дэвид)"
    const who = s.me?.name;
    if (partnerId) s.notify(partnerId, (d) => {
      const [title, body] = pushText(d.push.safehouseNew, { name: who ?? d.common.partner, item: (d.room.items as Record<string, { name: string }>)[def.key]?.name.toLocaleLowerCase() ?? def.key });
      return [title, capFirst(body)];
    });
  });
  const place = (key: string, placed: boolean) => guard(async () => {
    await s.run(() => backend.placeRoomItem(key, placed), placed ? t.room.inRoom : t.room.putAwayToast);
  });

  return (
    <Sheet onClose={onClose} tall>
      <div className="sheet-body room-shop">
        <div className="row" style={{ alignItems: 'baseline' }}>
          <div className="display grow" style={{ fontSize: 30 }}>{filter === 'all' ? t.room.shopTitle : slotName(filter)}</div>
          <span className="cash">{formatCash(cash)}</span>
        </div>
        <p className="dim" style={{ margin: '4px 0 10px' }}>{t.room.shopHint}</p>
        <div className="chips room-shop-filter">
          <button className={`chip ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>{t.room.all}</button>
          {SLOTS.map((sl) => <button key={sl} className={`chip ${filter === sl ? 'on' : ''}`} onClick={() => setFilter(sl)}>{slotName(sl)}</button>)}
        </div>
        {slots.map((sl) => {
          const items = ROOM_ITEMS.filter((i) => i.slot === sl);
          const placedPurchase = world.room.some((r) => r.placed && items.some((i) => i.key === r.item_key));
          return (
            <div key={sl}>
              {filter === 'all' && <div className="section-title">{slotName(sl)}</div>}
              <div className="col" style={{ gap: 8 }}>
                {items.map((def) => {
                  const mine = owned.get(def.key);
                  const inRoom = layout[sl]?.key === def.key;
                  const lock = unlockStatus(def, world);
                  const can = canBuy(def, world, uid);
                  let action: ReactNode;
                  if (def.starter) {
                    action = inRoom ? <span className="hud room-state">{t.room.inRoom}</span>
                      : <button className="btn sm ghost" onClick={() => { const cur = world.room.find((r) => r.placed && items.some((i) => i.key === r.item_key)); if (cur) place(cur.item_key, false); }}>{t.room.putBack}</button>;
                  } else if (mine) {
                    action = inRoom
                      ? <button className="btn sm ghost" onClick={() => place(def.key, false)}>{t.room.putAway}</button>
                      : <button className="btn sm primary" onClick={() => place(def.key, true)}>{t.room.place}</button>;
                  } else if (!lock.open) {
                    action = <span className="hud room-lock"><Icon name="lock" size={13} /> {lock.reason}</span>;
                  } else {
                    action = <button className="btn sm primary" disabled={!can.ok} title={can.reason} onClick={() => buy(def)}>{formatCash(def.price)}</button>;
                  }
                  return (
                    <div key={def.key} className={`room-shop-row ${!lock.open && !mine ? 'locked' : ''}`} data-shop-item={def.key}>
                      <Thumb itemKey={def.key} />
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600 }}>{def.name}{inRoom && !def.starter ? <span className="room-tick"> ✓</span> : null}</div>
                        <div className="dim" style={{ fontSize: 13 }}>{def.blurb}</div>
                        {mine && <div className="hud mute" style={{ fontSize: 11 }}>{fill(t.room.boughtBy, { name: world.profiles.find((p) => p.id === mine.bought_by)?.name ?? t.common.partner })}</div>}
                        {!mine && lock.open && !can.ok && !def.starter && <div className="hud mute" style={{ fontSize: 11 }}>{can.reason}</div>}
                      </div>
                      {action}
                    </div>
                  );
                })}
                {!placedPurchase && !items.some((i) => i.starter) && <div className="hud mute" style={{ fontSize: 12 }}>{t.room.spotEmpty}</div>}
              </div>
            </div>
          );
        })}
        <div style={{ height: 20 }} />
      </div>
    </Sheet>
  );
}

function Thumb({ itemKey }: { itemKey: string }) {
  const url = useMemo(() => itemThumb(itemKey), [itemKey]);
  return <span className="room-thumb" aria-hidden="true"><img src={url} alt="" /></span>;
}
