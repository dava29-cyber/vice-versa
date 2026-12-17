import { useEffect, useMemo, useRef, useState } from 'react';
import { ShareToChat } from '../components/ShareToChat';
import { createPortal } from 'react-dom';
import * as maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import { useStore } from '../store';
import { loadNeonStyle, reverseName, searchPlaces, type PlaceResult } from '../lib/mapStyle';
import { CAT } from '../game/categories';
import { isLocked, participantsOf } from '../game/missionFlow';
import { playerIds } from '../game/stats';
import { rankTitle } from '../game/progression';
import { wantedStars, timeLeftLabel } from '../game/wanted';
import { Icon } from '../components/Icon';
import { Avatar } from '../components/Avatar';
import { Stars } from '../components/Stars';
import { XpBar } from '../components/XpBar';
import type { Memory, Mission, Place, Profile } from '../game/types';
import { usePhotoUrl } from '../components/Photo';
import { MEMORY_ICON } from './memoryIcons';
import { placeIcon } from '../game/places';
import { distanceM, formatDistance } from '../lib/geo';
import { fill, tr, useT } from '../i18n';
import { levelOf } from '../game/privacy';
import { currentTheme, useTheme } from '../lib/theme';
import { Bell } from '../components/Bell';
import { ChatButton } from '../components/ChatButton';
import { GameCash } from '../components/ui';
import { backend } from '../backend';

maplibregl.setWorkerUrl(workerUrl);

/** Midtown Manhattan: where the map opens before GPS answers. */
export const DEFAULT_CENTER: [number, number] = [-73.9857, 40.7484];
const OPEN = new Set(['offered', 'active', 'review']);

type Blip =
  | { key: string; kind: 'mission'; m: Mission; lat: number; lng: number; locked: boolean }
  | { key: string; kind: 'player'; p: Profile; lat: number; lng: number; self: boolean }
  | { key: string; kind: 'place'; place: Place; owner: Profile | undefined; lat: number; lng: number }
  | { key: string; kind: 'memory'; mem: Memory; lat: number; lng: number };

export function MapScreen({ visible }: { visible: boolean }) {
  const t = useT();
  const s = useStore();
  const { world, session, me, partner, totals, position, pick } = s;
  const box = useRef<HTMLDivElement>(null);
  const mapRef = useRef<maplibregl.Map | null>(null);
  const els = useRef(new Map<string, { el: HTMLDivElement; marker: maplibregl.Marker | null }>());
  const [ready, setReady] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [placeId, setPlaceId] = useState<string | null>(null);
  const creditsEl = useRef<HTMLElement | null>(null);
  const toolbarLeft = useRef<HTMLDivElement>(null);
  const now = Date.now();
  const uid = session?.userId ?? '';

  useEffect(() => { s.startLocation(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // create map once
  useEffect(() => {
    let dead = false;
    loadNeonStyle(currentTheme()).then((style) => {
      if (dead || !box.current) return;
      const start = firstCenter();
      const map = new maplibregl.Map({
        container: box.current,
        style,
        center: start,
        zoom: 13.2,
        pitch: 50,
        bearing: -17,
        attributionControl: false,
        maxPitch: 70,
        locale: { 'Map.Title': tr().map.mapAria, 'AttributionControl.ToggleAttribution': tr().map.attribution },
      });
      mapRef.current = map;
      // the credits live in the map's bottom row, folded into their (i) button (see the effect below)
      const credits = new maplibregl.AttributionControl({ compact: true });
      creditsEl.current = credits.onAdd(map);
      map.on('load', () => setReady(true));
      // fallback style has no 'load' sources to wait on in some browsers
      setTimeout(() => setReady(true), 1500);
    });
    return () => { dead = true; mapRef.current?.remove(); mapRef.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function firstCenter(): [number, number] {
    if (position) return [position.lng, position.lat];
    const withLoc = world?.missions.find((m) => OPEN.has(m.status) && m.lat != null);
    if (withLoc) return [withLoc.lng!, withLoc.lat!];
    if (me?.lat != null) return [me.lng!, me.lat];
    if (partner?.lat != null) return [partner.lng!, partner.lat];
    return DEFAULT_CENTER;
  }

  // day or night: repaint the same streets when the appearance changes
  const { theme } = useTheme();
  const paintedAs = useRef(theme);
  useEffect(() => {
    if (!mapRef.current || paintedAs.current === theme) return;
    paintedAs.current = theme;
    void loadNeonStyle(theme).then((style) => mapRef.current?.setStyle(style));
  }, [theme, ready]);

  // the first real GPS fix recentres the map once
  const centred = useRef(false);
  useEffect(() => {
    if (position && mapRef.current && !centred.current) {
      centred.current = true;
      mapRef.current.easeTo({ center: [position.lng, position.lat], duration: 1200 });
    }
  }, [position, ready]);

  useEffect(() => { if (visible) setTimeout(() => mapRef.current?.resize(), 50); }, [visible]);

  // the map credits: in the bottom row next to the demo pill; while picking a spot, in the map's own corner
  useEffect(() => {
    const el = creditsEl.current;
    const corner = box.current?.querySelector('.maplibregl-ctrl-bottom-left');
    const home = pick ? corner : toolbarLeft.current;
    if (!el || !home) return;
    home.appendChild(el);
    el.classList.remove('maplibregl-compact-show');
  }, [ready, pick]);

  const ids = world ? playerIds(world) : [];
  const blips: Blip[] = useMemo(() => {
    if (!world) return [];
    const out: Blip[] = [];
    for (const pl of world.places) {
      out.push({ key: 'pl' + pl.id, kind: 'place', place: pl, owner: world.profiles.find((p) => p.id === pl.user_id), lat: pl.lat, lng: pl.lng });
    }
    // Memory lane: the memories you pinned somewhere, next to the missions you did
    if (showHistory) for (const mem of world.memories ?? []) {
      if (mem.lat != null && mem.lng != null) out.push({ key: 'mem' + mem.id, kind: 'memory', mem, lat: mem.lat, lng: mem.lng });
    }
    for (const m of world.missions) {
      if (m.lat == null || m.lng == null) continue;
      const open = OPEN.has(m.status);
      if (showHistory ? m.status !== 'completed' : !open) continue;
      out.push({ key: 'm' + m.id, kind: 'mission', m, lat: m.lat, lng: m.lng, locked: isLocked(m, uid, now) });
    }
    for (const p of world.profiles) {
      const self = p.id === uid;
      const pos = self && position ? position : p.lat != null && p.lng != null && p.share_location ? { lat: p.lat, lng: p.lng } : null;
      if (pos) out.push({ key: 'p' + p.id + (self ? 'me' : ''), kind: 'player', p, self, ...pos });
    }
    return out;
  }, [world, uid, position, showHistory, now]); // eslint-disable-line react-hooks/exhaustive-deps

  function elFor(key: string) {
    let rec = els.current.get(key);
    if (!rec) {
      const el = document.createElement('div');
      rec = { el, marker: null };
      els.current.set(key, rec);
    }
    return rec.el;
  }

  // attach / move / remove markers
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !ready) return;
    const live = new Set(blips.map((b) => b.key));
    for (const b of blips) {
      const rec = els.current.get(b.key)!;
      if (!rec.marker) rec.marker = new maplibregl.Marker({ element: rec.el, anchor: b.kind === 'mission' ? 'bottom' : 'center' }).setLngLat([b.lng, b.lat]).addTo(map);
      else rec.marker.setLngLat([b.lng, b.lat]);
    }
    for (const [k, rec] of els.current) {
      if (!live.has(k)) { rec.marker?.remove(); els.current.delete(k); }
    }
  }, [blips, ready]);

  const myJobs = useMemo(() => {
    if (!world) return [];
    return world.missions
      .filter((m) => OPEN.has(m.status) && (participantsOf(m, ids).includes(uid) || m.created_by === uid))
      .sort((a, b) => (a.deadline ? Date.parse(a.deadline) : Infinity) - (b.deadline ? Date.parse(b.deadline) : Infinity));
  }, [world, uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const selectedPlace = placeId ? world?.places.find((p) => p.id === placeId) ?? null : null;
  const selectedOwner = selectedPlace ? world?.profiles.find((p) => p.id === selectedPlace.user_id) : undefined;

  const flyTo = (lat: number, lng: number) => mapRef.current?.flyTo({ center: [lng, lat], zoom: 15.5, pitch: 55, speed: 1.4 });

  // "Show on map" from a memory: Memory lane, there
  const { mapFocus } = s;
  useEffect(() => {
    if (!mapFocus || !ready) return;
    setShowHistory(!mapFocus.placeId);
    setPlaceId(mapFocus.placeId ?? null);
    setTimeout(() => { mapRef.current?.resize(); flyTo(mapFocus.lat, mapFocus.lng); }, 80);
  }, [mapFocus?.at, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="map-screen" role="region" aria-label={t.map.region} style={{ display: visible ? 'block' : 'none' }}>
      <p className="sr-only map-summary">{fill(t.map.summary, { missions: blips.filter((b) => b.kind === 'mission').length, places: blips.filter((b) => b.kind === 'place').length })}</p>
      <div ref={box} className="map-canvas" />
      <div className="map-vignette" />

      {blips.map((b) =>
        createPortal(
          b.kind === 'mission' ? (
            <MissionBlip m={b.m} locked={b.locked} mine={participantsOf(b.m, ids).includes(uid)} history={showHistory} onClick={() => { flyTo(b.lat, b.lng); s.openMission(b.m.id); }} />
          ) : b.kind === 'memory' ? (
            <MemoryBlip mem={b.mem} onClick={() => { flyTo(b.lat, b.lng); s.openMemories({ id: 'memory:' + b.mem.id }); }} />
          ) : b.kind === 'place' ? (
            <PlaceBlip place={b.place} owner={b.owner} onClick={() => { flyTo(b.lat, b.lng); setPlaceId(b.place.id); }} />
          ) : (
            <PlayerBlip p={b.p} self={b.self} />
          ),
          elFor(b.key),
          b.key,
        ),
      )}

      {pick ? (
        <PickOverlay map={mapRef} />
      ) : (
        <>
          <div className="hud-top">
            <button className="player-card panel" onClick={() => s.setTab('progress')}>
              <Avatar p={me} size={50} level={totals?.level.level} />
              <div className="grow">
                <div className="row" style={{ gap: 8, justifyContent: 'space-between' }}>
                  <span className="hud ellipsis map-me-name">{me?.name}</span>
                  <GameCash n={totals?.cash ?? 0} className="map-me-cash" />
                </div>
                <div className="hud dim ellipsis map-me-rank">
                  {rankTitle(totals?.level.level ?? 1)} · {totals?.xp ?? 0} XP{totals?.streak ? ` · 🔥${totals.streak}` : ''}
                </div>
                <XpBar progress={totals?.level.progress ?? 0} />
              </div>
            </button>
            <div className="hud-buttons">
              <ChatButton />
              <Bell />
            </div>
          </div>
          {showHistory && <div className="map-mode-tag hud">{t.map.memoryLane}</div>}

          <div className="map-bottom">
            <div className="map-toolbar">
              <div className="map-toolbar-left" ref={toolbarLeft}>
                {backend.mode === 'demo' && (
                  <button className="demo-tag hud" aria-label={fill(t.nav.demoTag, { name: me?.name ?? '' })} onClick={() => backend.switchPlayer?.()}><span className="demo-word">{t.nav.demoWord} · </span>{me?.name ?? ''} ⇄</button>
                )}
              </div>
              <div className="map-controls">
                <button className="icon-btn safehouse-btn" aria-label={t.map.safehouse} onClick={() => s.openSafehouse(true)}>
                  <Icon name="home" />
                </button>
                <button className="icon-btn" aria-label={t.map.centerMe} onClick={() => position ? flyTo(position.lat, position.lng) : s.toast(t.map.waitingGps)}>
                  <Icon name="locate" />
                </button>
                <button className={`icon-btn ${showHistory ? 'on' : ''}`} aria-label={t.map.toggleHistory} aria-pressed={showHistory} onClick={() => setShowHistory((h) => !h)}>
                  <Icon name={showHistory ? 'clock' : 'target'} />
                </button>
              </div>
            </div>
            {selectedPlace && (
              <div className="place-card panel">
                <div className="place-card-head">
                  <span className="place-ico" style={{ ['--c' as string]: selectedOwner?.color ?? '#fff' }}><Icon name={placeIcon(selectedPlace.kind)} size={20} /></span>
                  <div className="grow" style={{ minWidth: 0 }}>
                    <div className="display ellipsis place-card-title">{selectedPlace.name}</div>
                    <div className="hud dim ellipsis place-card-sub">{selectedOwner?.id === uid ? t.map.yourPlace : fill(t.map.theirPlace, { name: selectedOwner?.name ?? t.common.partner })}{selectedPlace.address && selectedPlace.address !== selectedPlace.name ? ` · ${selectedPlace.address}` : ''}</div>
                  </div>
                  <button className="icon-btn sm plain" aria-label={t.map.closePlace} onClick={() => setPlaceId(null)}><Icon name="x" size={16} /></button>
                </div>
                <div className="place-card-actions">
                  <button className="btn sm primary grow" onClick={() => { setPlaceId(null); s.openComposer({ lat: selectedPlace.lat, lng: selectedPlace.lng, place_name: selectedPlace.name }); }}>{t.map.planHere}</button>
                  <ShareToChat type="place" id={selectedPlace.id} title={selectedPlace.name} className="icon-only" />
                </div>
              </div>
            )}
            <div className="job-strip" style={{ display: selectedPlace ? 'none' : undefined }}>
              {myJobs.length === 0 && (
                <div className="job-card empty panel">
                  <div className="hud dim">{t.map.noOpen}</div>
                  <button className="btn sm primary" onClick={() => s.openComposer()}>{t.map.createOne}</button>
                </div>
              )}
              {myJobs.map((m) => {
                const c = CAT[m.category];
                const locked = isLocked(m, uid, now);
                const dist = position && m.lat != null ? distanceM(position, { lat: m.lat, lng: m.lng! }) : null;
                const incoming = m.status === 'offered' && m.created_by !== uid;
                return (
                  <button key={m.id} className="job-card panel" style={{ ['--c' as string]: c.color }}
                    onClick={() => { if (m.lat != null) flyTo(m.lat, m.lng!); s.openMission(m.id); }}>
                    <div className="row" style={{ gap: 6 }}>
                      <span className="job-ico"><Icon name={locked ? 'lock' : c.icon} size={14} /></span>
                      <span className="hud" style={{ fontSize: 12, color: c.color }}>{incoming ? t.jobs.incoming : m.status === 'review' ? t.jobs.status.review : m.created_by === uid && m.assignee ? t.map.sentTag : c.label}</span>
                      <span className="grow" />
                      <Stars n={wantedStars(m, now)} size={11} label={t.jobs.urgency} />
                    </div>
                    <div className="display ellipsis job-card-title">{locked ? t.jobs.classified : m.title}</div>
                    <div className="hud dim row" style={{ fontSize: 12, gap: 8, marginTop: 4 }}>
                      <span>{timeLeftLabel(m.deadline, now)}</span>
                      {dist != null && <span>· {formatDistance(dist)}</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function MissionBlip({ m, locked, mine, history, onClick }: { m: Mission; locked: boolean; mine: boolean; history: boolean; onClick: () => void }) {
  const c = CAT[m.category];
  return (
    <button className={`blip ${history ? 'history' : ''} ${mine ? 'mine' : ''}`} style={{ ['--c' as string]: locked ? '#ffffff' : c.color }} onClick={onClick}>
      {!history && <span className="blip-pulse" />}
      <span className="blip-pin">
        {locked ? <span className="display" style={{ fontSize: 20 }}>?</span> : <Icon name={c.icon} size={18} />}
      </span>
      {!locked && <span className="blip-label hud">{m.title}</span>}
    </button>
  );
}

function MemoryBlip({ mem, onClick }: { mem: Memory; onClick: () => void }) {
  const url = usePhotoUrl(mem.photos[0] ?? null);
  return (
    <button className="memory-pin" onClick={onClick} aria-label={mem.title}>
      {url ? <img src={url} alt="" draggable={false} /> : <Icon name={MEMORY_ICON[mem.kind]} size={16} />}
      <span className="blip-label hud">{mem.title}</span>
    </button>
  );
}

function PlaceBlip({ place, owner, onClick }: { place: Place; owner: Profile | undefined; onClick: () => void }) {
  return (
    <button className="place-pin" style={{ ['--c' as string]: owner?.color ?? '#ffffff' }} onClick={onClick} aria-label={place.name}>
      <Icon name={placeIcon(place.kind)} size={14} />
    </button>
  );
}

function PlayerBlip({ p, self }: { p: Profile; self: boolean }) {
  const t = useT();
  // a partner who shares only an approximate point is a neighbourhood, not a dot
  const approx = !self && levelOf(p) === 'approx';
  return (
    <div className={`player-blip ${self ? 'self' : ''} ${approx ? 'approx' : ''}`} style={{ ['--c' as string]: p.color }}>
      {approx ? <span className="blip-area" aria-hidden="true" /> : <span className="blip-pulse" />}
      <Avatar p={p} size={self ? 30 : 36} />
      {!self && <span className="blip-label hud">{approx ? fill(t.map.approxLabel, { name: p.name }) : p.name}</span>}
    </div>
  );
}

function PickOverlay({ map }: { map: React.RefObject<maplibregl.Map | null> }) {
  const { pick, position } = useStore();
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [busy, setBusy] = useState(false);
  const chosenName = useRef('');

  useEffect(() => {
    const m = map.current;
    if (m && pick?.initial) m.jumpTo({ center: [pick.initial.lng, pick.initial.lat], zoom: 15.5 });
    else if (m && position) m.jumpTo({ center: [position.lng, position.lat], zoom: 15 });
    m?.easeTo({ pitch: 0, bearing: 0, duration: 400 });
    return () => { map.current?.easeTo({ pitch: 50, bearing: -17, duration: 600 }); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (q.trim().length < 3) { setResults([]); return; }
    const t = setTimeout(() => {
      const c = map.current?.getCenter();
      searchPlaces(q, c ? { lat: c.lat, lng: c.lng } : position ?? { lat: DEFAULT_CENTER[1], lng: DEFAULT_CENTER[0] }).then(setResults).catch(() => setResults([]));
    }, 350);
    return () => clearTimeout(t);
  }, [q]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!pick) return null;
  const confirm = async () => {
    const c = map.current?.getCenter();
    if (!c) return pick.resolve(null);
    setBusy(true);
    const name = chosenName.current || (await reverseName(c.lat, c.lng));
    pick.resolve({ lat: c.lat, lng: c.lng, name });
  };
  return (
    <>
      <div className="pick-top">
        <div className="panel pick-search">
          <Icon name="search" size={18} />
          <input className="grow" placeholder={tr().map.search} value={q} onChange={(e) => { setQ(e.target.value); chosenName.current = ''; }} />
          <button onClick={() => pick.resolve(null)} aria-label={tr().common.cancel}><Icon name="x" /></button>
        </div>
        {results.length > 0 && (
          <div className="panel pick-results">
            {results.map((r, i) => (
              <button key={i} onClick={() => {
                chosenName.current = r.name;
                setResults([]); setQ(r.name);
                map.current?.flyTo({ center: [r.lng, r.lat], zoom: 16 });
              }}>
                <div style={{ fontWeight: 600 }}>{r.name}</div>
                <div className="dim" style={{ fontSize: 13 }}>{r.detail}</div>
              </button>
            ))}
          </div>
        )}
      </div>
      <div className="pick-cross"><Icon name="target" size={44} /></div>
      <div className="pick-bottom">
        <div className="hud dim center" style={{ fontSize: 13, marginBottom: 10 }}>{tr().map.dragHint}</div>
        <div className="row">
          {position && (
            <button className="btn ghost" onClick={() => map.current?.flyTo({ center: [position.lng, position.lat], zoom: 16 })}>
              <Icon name="locate" />
            </button>
          )}
          <button className="btn primary grow" disabled={busy} onClick={confirm}>{busy ? tr().map.locating : tr().map.setHere}</button>
        </div>
      </div>
    </>
  );
}
