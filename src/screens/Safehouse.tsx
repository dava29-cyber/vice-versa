import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../store';
import { backend } from '../backend';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { confirmAsk } from '../components/Confirm';
import { usePhotoUrl } from '../components/Photo';
import { useBusy } from '../lib/useBusy';
import { sfx } from '../lib/sound';
import { ROOM_ITEMS, SLOTS, canBuy, roomLayout, unlockStatus, type RoomItemDef, type Slot } from '../game/room';
import { achievementsFor } from '../game/achievements';
import { daysTogether, playerIds, playerTotals } from '../game/stats';
import { savingsTotal } from '../game/savings';
import { formatCash } from '../game/progression';
import { formatMoney } from '../game/money';
import {
  Calendar, ItemSprite, PhotoFrame, ROOM_H, ROOM_W, RoomDefs, RoomShade, RoomShell, SLOT_BOX, TrophyShelf, timeOfDay,
} from '../art/RoomArt';
import type { World } from '../game/types';

const SLOT_NAMES: Record<Slot, string> = {
  bed: 'Bed', sofa: 'Sofa', tv: 'TV corner', rug: 'Rug', light: 'Lights', plant: 'Plant', wall: 'Wall art',
  curtains: 'Curtains', music: 'Music', arcade: 'Arcade', safe: 'Savings',
};
const HINT_KEY = 'vv-safehouse-hint';

type Caption = { title: string; text: string; slot?: Slot };

/** The couple's shared room: drag to look around, pinch or double-tap to zoom, tap things. */
export function Safehouse() {
  const s = useStore();
  const { world, session, me, partner } = s;
  const uid = session?.userId ?? '';
  const [decorating, setDecorating] = useState(false);
  const [shop, setShop] = useState<Slot | 'all' | null>(null);
  const [caption, setCaption] = useState<Caption | null>(null);
  const [lights, setLights] = useState(true);
  const [tv, setTv] = useState(false);
  const [music, setMusic] = useState(false);
  const [bump, setBump] = useState<string | null>(null);
  const tod = useMemo(() => timeOfDay(), []);

  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !shop) s.openSafehouse(false); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [shop, s]);

  if (!world || !me) return null;
  const layout = roomLayout(world);
  const cash = playerTotals(world, uid).cash;
  const ids = playerIds(world);
  const trophies = ids.reduce((n, id) => n + achievementsFor(world, id).filter((a) => a.unlocked).length, 0);
  const memory = world.missions.filter((m) => m.status === 'completed' && m.proof_path)
    .sort((a, b) => Date.parse(b.completed_at ?? '') - Date.parse(a.completed_at ?? ''))[0] ?? null;
  const boughtBy = (key: string) => {
    const r = world.room.find((x) => x.item_key === key);
    return r ? world.profiles.find((p) => p.id === r.bought_by)?.name : undefined;
  };
  const hasLight = !!layout.light;

  const tapFixed = (what: 'window' | 'trophies' | 'photo' | 'calendar') => {
    sfx.tap();
    setBump(what);
    if (what === 'window') {
      const t = new Date().toLocaleTimeString('en-US', { timeZone: 'America/New_York', hour: 'numeric', minute: '2-digit' });
      setCaption({ title: 'The view', text: `${t} in New York. ${tod === 'night' ? 'The city never sleeps.' : tod === 'sunset' ? 'Golden hour over Midtown.' : tod === 'dawn' ? 'First light over the river.' : 'Not a cloud over Midtown.'}` });
    } else if (what === 'trophies') {
      setCaption({ title: 'Trophy shelf', text: trophies ? `${trophies} ${trophies === 1 ? 'trophy' : 'trophies'} between you. Every achievement lands here.` : 'Empty for now. Every achievement either of you unlocks lands here.' });
    } else if (what === 'photo') {
      setCaption({ title: 'Latest memory', text: memory ? `“${memory.title}”, ${new Date(memory.completed_at ?? '').toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}. Every proof photo is in Phone › Memories.` : 'Your next proof photo goes in this frame.' });
    } else {
      const d = daysTogether(world.crew.started_on);
      setCaption({ title: 'Calendar', text: d != null ? `Day ${d.toLocaleString()} together.` : 'Add the day you got together in Phone › Edit profile.' });
    }
  };

  const tapItem = (def: RoomItemDef) => {
    if (decorating) { setShop(def.slot); return; }
    setBump(def.key);
    const by = boughtBy(def.key);
    const credit = by ? ` Bought by ${by}.` : '';
    if (def.slot === 'light') { sfx.click(); setLights((l) => !l); setCaption({ title: def.name, text: `${lights ? 'Lights off.' : 'Lights on.'}${credit}`, slot: def.slot }); return; }
    if (def.slot === 'tv' && def.key !== 'tv_box') { sfx.click(); setTv((t) => !t); setCaption({ title: def.name, text: `${def.blurb}${credit}`, slot: def.slot }); return; }
    if (def.key === 'record_player') {
      if (!music) { sfx.record(); setMusic(true); setTimeout(() => setMusic(false), 3600); }
      setCaption({ title: def.name, text: `Now playing: “Late Night in the Village”.${credit}`, slot: def.slot });
      return;
    }
    sfx.tap();
    if (def.slot === 'safe') { setCaption({ title: def.name, text: `Saved together: ${formatMoney(savingsTotal(world.savings))}.${credit}`, slot: def.slot }); return; }
    setCaption({ title: def.name, text: `${def.blurb}${credit}`, slot: def.slot });
  };

  const hintSeen = (() => { try { return !!localStorage.getItem(HINT_KEY); } catch { return true; } })();

  return (
    <div className="safehouse" role="dialog" aria-modal="true" aria-label="Safehouse">
      <div className="safehouse-top">
        <button className="icon-btn" aria-label="Back" onClick={() => s.openSafehouse(false)}><Icon name="chevron" style={{ transform: 'rotate(180deg)' }} /></button>
        <div className="grow">
          <div className="display safehouse-title">Safehouse</div>
          <div className="hud dim" style={{ fontSize: 12 }}>{me.name}{partner ? ` & ${partner.name}` : ''} · {world.crew.name}</div>
        </div>
        <span className="cash safehouse-cash" aria-label="Your mission cash">{formatCash(cash)}</span>
      </div>

      <RoomView onFirstMove={() => { try { localStorage.setItem(HINT_KEY, '1'); } catch { /* fine */ } }} showHint={!hintSeen}>
        <RoomDefs />
        <RoomShell tod={tod} />
        <g className={bump === 'photo' ? 'room-bump' : undefined} onClick={() => tapFixed('photo')} data-thing="photo"><MemoryFrame path={memory?.proof_path ?? null} /></g>
        <g className={bump === 'trophies' ? 'room-bump' : undefined} onClick={() => tapFixed('trophies')} data-thing="trophies">
          <rect x={296} y={32} width={60} height={24} fill="transparent" /><TrophyShelf count={trophies} />
        </g>
        <g onClick={() => tapFixed('calendar')} data-thing="calendar"><Calendar /></g>
        <rect x={100} y={18} width={64} height={78} fill="transparent" onClick={() => tapFixed('window')} data-thing="window" />
        {/* back to front: what hangs on the wall, then furniture, then the rug in front */}
        {(['curtains', 'wall', 'light', 'bed', 'safe', 'plant', 'sofa', 'tv', 'music', 'arcade', 'rug'] as Slot[]).map((slot) => {
          const def = layout[slot];
          const [x, y, w, h] = SLOT_BOX[slot];
          if (!def) {
            return decorating ? (
              <g key={slot} className="room-marker" onClick={() => setShop(slot)} data-slot={slot}>
                <rect x={x + 0.5} y={y + 0.5} width={w - 1} height={h - 1} rx={2} />
                <text x={x + w / 2} y={y + h / 2 + 3}>+</text>
              </g>
            ) : null;
          }
          const on = slot === 'light' ? lights : slot === 'tv' ? tv : slot === 'music' ? music : false;
          return (
            <g key={slot} data-item={def.key} className={`room-item ${bump === def.key ? 'room-bump' : ''} ${decorating ? 'editing' : ''}`}
              onClick={() => tapItem(def)} onAnimationEnd={() => setBump(null)}>
              {slot !== 'light' && slot !== 'rug' && <rect x={x} y={y} width={w} height={h} fill="transparent" />}
              <ItemSprite itemKey={def.key} on={on} />
              {decorating && <rect className="room-marker-box" x={x + 0.5} y={y + 0.5} width={w - 1} height={h - 1} rx={2} />}
            </g>
          );
        })}
        <RoomShade tod={tod} lit={hasLight && lights} />
        {/* what gives off light stays bright after dark */}
        {tod !== 'day' && (
          <g pointerEvents="none" aria-hidden="true">
            {layout.light && lights && <ItemSprite itemKey={layout.light.key} on />}
            {layout.tv && tv && <ItemSprite itemKey={layout.tv.key} on />}
          </g>
        )}
      </RoomView>

      {caption && !decorating && (
        <div className="safehouse-caption panel" role="status">
          <div className="grow">
            <div className="hud" style={{ fontSize: 16, color: '#fff' }}>{caption.title}</div>
            <div className="dim" style={{ fontSize: 14 }}>{caption.text}</div>
          </div>
          {caption.slot && <button className="btn sm ghost" onClick={() => { setShop(caption.slot!); setCaption(null); }}>Change</button>}
          <button className="icon-btn sm" aria-label="Close" onClick={() => setCaption(null)}><Icon name="x" size={16} /></button>
        </div>
      )}

      <div className="safehouse-bottom">
        {decorating ? (
          <>
            <div className="hud dim grow" style={{ fontSize: 13 }}>Tap a spot to choose what goes there</div>
            <button className="btn primary" onClick={() => setDecorating(false)}>Done</button>
          </>
        ) : (
          <>
            <button className="btn ghost grow" onClick={() => { sfx.tap(); setCaption(null); setDecorating(true); }}><Icon name="edit" size={16} /> Decorate</button>
            <button className="btn primary grow" onClick={() => { sfx.tap(); setShop('all'); }}><Icon name="cash" size={16} /> Shop</button>
          </>
        )}
      </div>

      {shop && <RoomShop world={world} uid={uid} slot={shop} onClose={() => setShop(null)} />}
    </div>
  );
}

/** A still of the room's middle, for the card on the Phone screen. */
export function RoomPreview({ world }: { world: World }) {
  const layout = roomLayout(world);
  const tod = timeOfDay();
  return (
    <svg className="room-preview" viewBox="88 4 200 112" shapeRendering="crispEdges" aria-hidden="true">
      <RoomDefs />
      <RoomShell tod={tod} />
      {(['curtains', 'wall', 'light', 'bed', 'safe', 'plant', 'sofa', 'tv', 'rug'] as Slot[]).map((slot) => {
        const def = layout[slot];
        return def ? <ItemSprite key={slot} itemKey={def.key} on /> : null;
      })}
      <RoomShade tod={tod} lit={!!layout.light} />
    </svg>
  );
}

function MemoryFrame({ path }: { path: string | null }) {
  const url = usePhotoUrl(path);
  return <PhotoFrame url={url} />;
}

// ─── drag, pinch, double-tap ───

const VISIBLE_W = 140;
const MAX_ZOOM = 2.8;

function RoomView({ children, onFirstMove, showHint }: { children: ReactNode; onFirstMove: () => void; showHint: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const svg = useRef<SVGSVGElement>(null);
  const v = useRef({ x: 0, y: 0, z: 1, base: 1, w: 0, h: 0 });
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<{ x0: number; y0: number; z0: number; sx: number; sy: number; d0: number; mx: number; my: number; moved: number; t: number } | null>(null);
  const vel = useRef({ vx: 0, vy: 0, t: 0, x: 0, y: 0 });
  const swallow = useRef(false);
  const anim = useRef(0);
  const [hint, setHint] = useState(showHint);

  const apply = () => {
    const s = v.current;
    const cw = ROOM_W * s.base * s.z, ch = ROOM_H * s.base * s.z;
    s.x = cw <= s.w ? (s.w - cw) / 2 : Math.min(0, Math.max(s.w - cw, s.x));
    s.y = ch <= s.h ? (s.h - ch) / 2 : Math.min(0, Math.max(s.h - ch, s.y));
    const el = svg.current;
    if (!el) return;
    el.setAttribute('width', String(cw));
    el.setAttribute('height', String(ch));
    el.style.transform = `translate(${Math.round(s.x)}px, ${Math.round(s.y)}px)`;
  };

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const fit = (first: boolean) => {
      const s = v.current;
      const r = el.getBoundingClientRect();
      const cx = first ? 236 : (s.w / 2 - s.x) / (s.base * s.z); // keep what was centred in the middle
      s.w = r.width; s.h = r.height;
      // A phone is tall and the room is wide: show about half of it, like a cutaway set,
      // and let a drag reveal the rest. Zoom fills the screen.
      s.base = Math.max(r.width / ROOM_W, Math.min(r.height / ROOM_H, r.width / VISIBLE_W));
      s.x = s.w / 2 - cx * s.base * s.z;
      s.y = 0;
      apply();
    };
    fit(true);
    const ro = new ResizeObserver(() => fit(false));
    ro.observe(el);
    return () => { ro.disconnect(); cancelAnimationFrame(anim.current); };
  }, []);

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
    gesture.current = {
      x0: s.x, y0: s.y, z0: s.z, sx: mx, sy: my, mx, my, moved: gesture.current?.moved ?? 0, t: gesture.current?.t ?? performance.now(),
      d0: pts.length > 1 ? Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y) : 0,
    };
  };

  return (
    <div ref={box} className="room-view"
      onPointerDown={(e) => {
        cancelAnimationFrame(anim.current);
        if (pointers.current.size === 0) gesture.current = null;
        pointers.current.set(e.pointerId, local(e));
        swallow.current = false;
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
        // Capture only once it is a drag: capturing on press would send a tap's click to the
        // view instead of the thing that was tapped.
        if (g.moved > 8 && !(e.currentTarget as HTMLElement).hasPointerCapture?.(e.pointerId)) {
          try { (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId); } catch { /* gone already */ }
        }
        if (g.moved > 8 && hint) { setHint(false); onFirstMove(); }
      }}
      onPointerUp={(e) => {
        pointers.current.delete(e.pointerId);
        const g = gesture.current;
        if (pointers.current.size > 0) { start(); return; }
        if (!g) return;
        if (g.moved > 8) {
          swallow.current = true; // it was a drag, not a tap
          // a little glide after letting go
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
        }
      }}
      onPointerCancel={(e) => { pointers.current.delete(e.pointerId); }}
      onClickCapture={(e) => { if (swallow.current) { e.stopPropagation(); e.preventDefault(); swallow.current = false; } }}
      onDoubleClick={(e) => { const p = local(e); zoomAt(v.current.z > 1.3 ? 1 : 1.9, p.x, p.y); }}
      onWheel={(e) => { if (e.ctrlKey) { const p = local(e); zoomAt(v.current.z * (1 - e.deltaY / 200), p.x, p.y); } else { v.current.x -= e.deltaX || e.deltaY; apply(); } }}>
      <svg ref={svg} className="room-svg" viewBox={`0 0 ${ROOM_W} ${ROOM_H}`} shapeRendering="crispEdges" role="img" aria-label="Your safehouse">
        {children}
      </svg>
      {hint && <div className="room-hint hud" aria-hidden="true">Drag to look around · Pinch to zoom</div>}
    </div>
  );
}

// ─── the shop ───

function RoomShop({ world, uid, slot, onClose }: { world: World; uid: string; slot: Slot | 'all'; onClose: () => void }) {
  const s = useStore();
  const [, guard] = useBusy();
  const [filter, setFilter] = useState<Slot | 'all'>(slot);
  const layout = roomLayout(world);
  const owned = new Map(world.room.map((r) => [r.item_key, r]));
  const cash = playerTotals(world, uid).cash;
  const slots = filter === 'all' ? SLOTS : [filter];
  const partnerId = playerIds(world).find((id) => id !== uid);

  const buy = (def: RoomItemDef) => guard(async () => {
    if (!(await confirmAsk({ title: `Buy the ${def.name.toLowerCase()}?`, body: `${formatCash(def.price)} of your mission cash. It goes straight into the room.`, ok: 'Buy', tone: 'primary' }))) return;
    const ok = await s.run(async () => { await backend.buyRoomItem(def.key); return true; }, `${def.name} delivered to the safehouse`);
    if (!ok) return;
    sfx.cash();
    if (partnerId) void backend.notify(partnerId, '🏠 New in the safehouse', `${s.me?.name ?? 'Your partner'} got the ${def.name.toLowerCase()}. Come see.`);
  });
  const place = (key: string, placed: boolean) => guard(async () => {
    await s.run(() => backend.placeRoomItem(key, placed), placed ? 'In the room' : 'Put away');
  });

  return (
    <Sheet onClose={onClose} tall>
      <div className="sheet-body room-shop">
        <div className="row" style={{ alignItems: 'baseline' }}>
          <div className="display grow" style={{ fontSize: 30 }}>{filter === 'all' ? 'Safehouse shop' : SLOT_NAMES[filter]}</div>
          <span className="cash">{formatCash(cash)}</span>
        </div>
        <p className="dim" style={{ margin: '4px 0 10px' }}>Paid with your mission cash. Some things open with a level, an achievement or your savings.</p>
        <div className="chips room-shop-filter">
          <button className={`chip ${filter === 'all' ? 'on' : ''}`} onClick={() => setFilter('all')}>All</button>
          {SLOTS.map((sl) => <button key={sl} className={`chip ${filter === sl ? 'on' : ''}`} onClick={() => setFilter(sl)}>{SLOT_NAMES[sl]}</button>)}
        </div>
        {slots.map((sl) => {
          const items = ROOM_ITEMS.filter((i) => i.slot === sl);
          const placedPurchase = world.room.some((r) => r.placed && items.some((i) => i.key === r.item_key));
          return (
            <div key={sl}>
              {filter === 'all' && <div className="section-title">{SLOT_NAMES[sl]}</div>}
              <div className="col" style={{ gap: 8 }}>
                {items.map((def) => {
                  const mine = owned.get(def.key);
                  const inRoom = layout[sl]?.key === def.key;
                  const lock = unlockStatus(def, world);
                  const can = canBuy(def, world, uid);
                  let action: ReactNode;
                  if (def.starter) {
                    action = inRoom ? <span className="hud room-state">In the room</span>
                      : <button className="btn sm ghost" onClick={() => { const cur = world.room.find((r) => r.placed && items.some((i) => i.key === r.item_key)); if (cur) place(cur.item_key, false); }}>Put back</button>;
                  } else if (mine) {
                    action = inRoom
                      ? <button className="btn sm ghost" onClick={() => place(def.key, false)}>Put away</button>
                      : <button className="btn sm primary" onClick={() => place(def.key, true)}>Place</button>;
                  } else if (!lock.open) {
                    action = <span className="hud room-lock"><Icon name="lock" size={13} /> {lock.reason}</span>;
                  } else {
                    action = <button className="btn sm primary" disabled={!can.ok} title={can.reason} onClick={() => buy(def)}>{formatCash(def.price)}</button>;
                  }
                  return (
                    <div key={def.key} className={`room-shop-row ${!lock.open && !mine ? 'locked' : ''}`} data-shop-item={def.key}>
                      <Thumb itemKey={def.key} slot={sl} />
                      <div className="grow" style={{ minWidth: 0 }}>
                        <div style={{ fontWeight: 600 }}>{def.name}{inRoom && !def.starter ? <span className="room-tick"> ✓</span> : null}</div>
                        <div className="dim" style={{ fontSize: 13 }}>{def.blurb}</div>
                        {mine && <div className="hud mute" style={{ fontSize: 11 }}>Bought by {world.profiles.find((p) => p.id === mine.bought_by)?.name}</div>}
                        {!mine && lock.open && !can.ok && !def.starter && <div className="hud mute" style={{ fontSize: 11 }}>{can.reason}</div>}
                      </div>
                      {action}
                    </div>
                  );
                })}
                {!placedPurchase && !items.some((i) => i.starter) && <div className="hud mute" style={{ fontSize: 12 }}>Nothing here yet.</div>}
              </div>
            </div>
          );
        })}
        <div style={{ height: 20 }} />
      </div>
    </Sheet>
  );
}

function Thumb({ itemKey, slot }: { itemKey: string; slot: Slot }) {
  const [x, y, w, h] = SLOT_BOX[slot];
  const pad = 3;
  return (
    <svg className="room-thumb" viewBox={`${x - pad} ${y - pad} ${w + pad * 2} ${h + pad * 2}`} shapeRendering="crispEdges" aria-hidden="true">
      <RoomDefs />
      <ItemSprite itemKey={itemKey} on />
    </svg>
  );
}
