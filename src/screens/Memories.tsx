// Memories: the couple's timeline. It fills itself from what already happened (missions, daily photos, anniversaries,
// goals reached, decisions made); the couple adds the rest by hand: a trip, a first date, a photo with a few words.
// Organized by date, place and kind. Only the two of them see it. No points for memories.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { backend } from '../backend';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { Photo } from '../components/Photo';
import { confirmAsk } from '../components/Confirm';
import { useBusy } from '../lib/useBusy';
import { compressImage } from '../lib/image';
import { friendlyError } from '../lib/errors';
import { markBusy } from '../lib/updateGate';
import { fill, plural, pushText, useT, type Dict } from '../i18n';
import { capFirst, fmtDate, fmtMonthYear, fmtNum } from '../i18n/format';
import {
  filterMemories, memoryPlaces, memoryTimeline, monthsOf, onThisDay, MEMORY_FILTERS, type MemoryFilter, type MemoryItem,
} from '../game/memories';
import { dayKey } from '../game/stats';
import { MAX_MEMORY_PHOTOS, MEMORY_KINDS, type Memory, type MemoryKind, type World } from '../game/types';
import { MEMORY_ICON, SOURCE_ICON } from './memoryIcons';

const URL_MEMORIES = '/?tab=phone&memories';

type View =
  | { kind: 'list'; tab: 'timeline' | 'places' }
  | { kind: 'item'; key: string }
  | { kind: 'edit'; m: Memory | null; preset?: Partial<Memory> };

const longDay = (d: string) => fmtDate(d, { day: 'numeric', month: 'long', year: 'numeric' });
const shortDay = (d: string) => fmtDate(d, { day: 'numeric', month: 'short' });

/** What the timeline calls an item. */
export function itemTitle(i: MemoryItem, t: Dict): string {
  switch (i.source) {
    case 'together': return t.memories.together;
    case 'anniversary': return plural(t.memories.yearsTogether, i.n);
    case 'days': return fill(t.memories.daysTogether, { n: fmtNum(i.n) });
    case 'missions': return plural(t.memories.missionsN, i.n);
    case 'savings': return fill(t.memories.savedFor, { title: i.title });
    case 'daily': return (t.daily as Record<string, { title: string }>)[i.title]?.title ?? t.memories.dailyPhoto;
    default: return i.title;
  }
}
const itemIcon = (i: MemoryItem) => (i.source === 'memory' || i.source === 'mission' ? MEMORY_ICON[i.kind] : SOURCE_ICON[i.source] ?? MEMORY_ICON[i.kind]);
const dayRange = (i: Pick<MemoryItem, 'day' | 'end_day'>) =>
  i.end_day && i.end_day !== i.day ? `${shortDay(i.day)} – ${longDay(i.end_day)}` : longDay(i.day);

/** The card on the phone screen: the latest photos and how many memories there are. */
export function MemoriesCard() {
  const t = useT();
  const s = useStore();
  const { world } = s;
  const today = dayKey(Date.now());
  const items = useMemo(() => (world ? memoryTimeline(world, today) : []), [world, today]);
  if (!world) return null;
  const photos = items.filter((i) => i.photos.length).slice(0, 3);
  const otd = onThisDay(items, today)[0];
  return (
    <button className="card safehouse-card memories-card rise" onClick={() => s.openMemories({})} aria-label={t.memories.title}>
      <span className="memories-stack" aria-hidden="true">
        {photos.length === 0 ? <span className="memories-stack-empty"><Icon name="camera" size={30} /></span>
          : photos.map((i, n) => <Photo key={i.key} path={i.photos[0]} className={`stack-${n}`} />)}
      </span>
      <div className="safehouse-card-text">
        <div className="display mem-card-title">{t.memories.title}</div>
        <div className="dim" style={{ fontSize: 14 }}>
          {otd ? fill(t.memories.onThisDayCard, { title: itemTitle(otd, t) }) : items.length ? plural(t.memories.count, items.length) : t.memories.cardLine}
        </div>
      </div>
      <Icon name="chevron" />
    </button>
  );
}

/** The timeline, full height. Opened from the phone, the map (a pinned memory) or a link. */
export function Memories() {
  const s = useStore();
  const { world, session, memories: route } = s;
  const today = dayKey(Date.now());
  const items = useMemo(() => (world ? memoryTimeline(world, today) : []), [world, today]);
  const [view, setView] = useState<View>(() => (route?.id ? { kind: 'item', key: route.id } : { kind: 'list', tab: 'timeline' }));
  const [filter, setFilter] = useState<MemoryFilter>('all');
  const [place, setPlace] = useState<string | null>(route?.place ?? null);
  const [lightbox, setLightbox] = useState<{ photos: string[]; i: number; title: string } | null>(null);
  const body = useRef<HTMLDivElement>(null);
  // the map can open another memory while the sheet is open
  useEffect(() => { if (route?.id) setView({ kind: 'item', key: route.id }); }, [route?.id]);
  // each view starts at its top
  useEffect(() => { body.current?.closest('.sheet')?.scrollTo({ top: 0 }); }, [view]);
  if (!world || !route) return null;
  const uid = session?.userId ?? '';
  const close = () => s.openMemories(null);
  const toList = () => setView({ kind: 'list', tab: 'timeline' });
  const open = (key: string) => setView({ kind: 'item', key });

  let content;
  if (view.kind === 'edit') {
    content = <EditView m={view.m} preset={view.preset} world={world} uid={uid}
      onDone={(id) => (id ? open('memory:' + id) : toList())} onBack={() => (view.m ? open('memory:' + view.m.id) : toList())} />;
  } else if (view.kind === 'item') {
    const item = items.find((i) => i.key === view.key);
    content = item
      ? <ItemView item={item} world={world} onBack={toList} onEdit={(m) => setView({ kind: 'edit', m })} onPreset={(p) => setView({ kind: 'edit', m: null, preset: p })}
          onPhoto={(i) => setLightbox({ photos: item.photos, i, title: item.title })} />
      : <ListView items={items} world={world} tab="timeline" filter={filter} place={place} onTab={() => {}} onFilter={setFilter} onPlace={setPlace} onOpen={open} onNew={() => setView({ kind: 'edit', m: null })} />;
  } else {
    content = <ListView items={items} world={world} tab={view.tab} filter={filter} place={place} onTab={(tab) => setView({ kind: 'list', tab })}
      onFilter={setFilter} onPlace={(k) => { setPlace(k); setView({ kind: 'list', tab: 'timeline' }); }} onOpen={open} onNew={() => setView({ kind: 'edit', m: null })} />;
  }
  return (
    <>
      <Sheet onClose={close} tall hidden={!!s.pick}>
        <div ref={body} className="sheet-body memories" key={view.kind + ('key' in view ? view.key : '')}>{content}</div>
      </Sheet>
      {lightbox && <Lightbox {...lightbox} world={world} onClose={() => setLightbox(null)} />}
    </>
  );
}

function ListView({ items, world, tab, filter, place, onTab, onFilter, onPlace, onOpen, onNew }: {
  items: MemoryItem[]; world: World; tab: 'timeline' | 'places'; filter: MemoryFilter; place: string | null;
  onTab: (t: 'timeline' | 'places') => void; onFilter: (f: MemoryFilter) => void; onPlace: (k: string | null) => void; onOpen: (key: string) => void; onNew: () => void;
}) {
  const t = useT();
  const s = useStore();
  const today = dayKey(Date.now());
  const places = useMemo(() => memoryPlaces(items), [items]);
  const shown = useMemo(() => filterMemories(items, filter, place), [items, filter, place]);
  const otd = useMemo(() => (place || filter !== 'all' ? [] : onThisDay(items, today)), [items, place, filter, today]);
  const placeLabel = (p: (typeof places)[number]) => p.name || itemTitle(p.latest, t);
  const here = place ? places.find((p) => p.key === place) : undefined;
  const placeName = here ? placeLabel(here) : '';
  return (
    <>
      <div className="row decide-head-row">
        <div className="display" style={{ fontSize: 30 }}>{t.memories.title}</div>
        <button className="btn sm primary" onClick={onNew}><Icon name="plus" size={15} /> {t.memories.add}</button>
      </div>
      <div className="seg mem-tabs" role="tablist">
        <button role="tab" aria-selected={tab === 'timeline'} className={`seg-btn hud ${tab === 'timeline' ? 'on' : ''}`} onClick={() => onTab('timeline')}>{t.memories.timeline}</button>
        <button role="tab" aria-selected={tab === 'places'} className={`seg-btn hud ${tab === 'places' ? 'on' : ''}`} onClick={() => onTab('places')}>{t.memories.places} · {places.length}</button>
      </div>

      {tab === 'places' ? (
        <div className="col mem-places">
          {places.length === 0 && <div className="card empty-card dim">{t.memories.placesEmpty}</div>}
          {places.map((p) => (
            <div key={p.key} className="card mem-place">
              <button className="mem-place-main" onClick={() => onPlace(p.key)}>
                {p.photo ? <Photo path={p.photo} className="mem-thumb" /> : <span className="mem-thumb mem-thumb-ico"><Icon name="pin" size={20} /></span>}
                <span className="grow" style={{ minWidth: 0 }}>
                  <span className="mem-title ellipsis">{placeLabel(p)}</span>
                  <span className="dim mem-meta">{p.count > 1 ? `${plural(t.memories.count, p.count)} · ${fill(t.memories.lastTime, { date: longDay(p.last) })}` : longDay(p.last)}</span>
                </span>
              </button>
              {p.lat != null && p.lng != null && (
                <button className="icon-btn sm" aria-label={t.memories.showOnMap} onClick={() => s.showOnMap(p.lat!, p.lng!)}><Icon name="map" size={16} /></button>
              )}
            </div>
          ))}
        </div>
      ) : (
        <>
          <div className="chips mem-filters" role="radiogroup" aria-label={t.memories.title}>
            {MEMORY_FILTERS.map((f) => (
              <button key={f} role="radio" aria-checked={filter === f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => onFilter(f)}>{t.memories.filters[f]}</button>
            ))}
          </div>
          {place && (
            <div className="row mem-at">
              <Icon name="pin" size={15} /> <span className="grow ellipsis">{fill(t.memories.atPlace, { place: placeName })}</span>
              <button className="hud link-btn" onClick={() => onPlace(null)}>{t.memories.showAll}</button>
            </div>
          )}
          {otd.length > 0 && (
            <div className="card mem-otd">
              <div className="hud mem-otd-head"><Icon name="clock" size={14} /> {t.memories.onThisDay}</div>
              {otd.map((i) => (
                <button key={i.key} className="mem-otd-row" onClick={() => onOpen(i.key)}>
                  <span className="mem-title ellipsis">{itemTitle(i, t)}</span>
                  <span className="dim mem-meta">{plural(t.memories.yearsAgo, Number(today.slice(0, 4)) - Number(i.day.slice(0, 4)))}</span>
                </button>
              ))}
            </div>
          )}
          {shown.length === 0 && <div className="card empty-card dim" style={{ marginTop: 12 }}>{items.length ? t.memories.emptyFilter : t.memories.empty}</div>}
          {filter === 'photos' ? (
            <div className="mem-grid">
              {shown.flatMap((i) => i.photos.map((p, n) => (
                <button key={i.key + n} className="mem-grid-cell" onClick={() => onOpen(i.key)} aria-label={itemTitle(i, t)}><Photo path={p} /></button>
              )))}
            </div>
          ) : monthsOf(shown).map((g) => (
            <section key={g.month} className="mem-month">
              <div className="section-title">{capFirst(fmtMonthYear(g.month + '-01'))}</div>
              <div className="col" style={{ gap: 8 }}>
                {g.items.map((i) => <Row key={i.key} i={i} world={world} onOpen={() => onOpen(i.key)} />)}
              </div>
            </section>
          ))}
        </>
      )}
    </>
  );
}

function Row({ i, world, onOpen }: { i: MemoryItem; world: World; onOpen: () => void }) {
  const t = useT();
  const milestone = i.kind === 'milestone' && i.source !== 'memory';
  return (
    <button className={`card mem-row k-${i.kind} ${milestone ? 'is-milestone' : ''}`} onClick={onOpen}>
      {i.photos.length ? <Photo path={i.photos[0]} className="mem-thumb" /> : <span className="mem-thumb mem-thumb-ico"><Icon name={itemIcon(i)} size={20} /></span>}
      <span className="grow" style={{ minWidth: 0 }}>
        <span className="mem-title ellipsis">{itemTitle(i, t)}</span>
        <span className="dim mem-meta ellipsis">
          {dayRange(i)}{i.place?.name ? ` · ${i.place.name}` : ''}{i.source === 'decision' && i.detail ? ` · ${i.detail}` : ''}
        </span>
      </span>
      {i.photos.length > 1 && <span className="hud dim mem-count">{i.photos.length}</span>}
      <span className="hud mem-src">{i.source === 'memory' ? t.memories.kinds[i.kind] : t.memories.sources[i.source]}</span>
      {world.crew.frame_photo && i.photos.includes(world.crew.frame_photo) && <Icon name="home" size={14} className="mem-framed-ico" />}
    </button>
  );
}

function ItemView({ item, world, onBack, onEdit, onPreset, onPhoto }: {
  item: MemoryItem; world: World; onBack: () => void; onEdit: (m: Memory) => void; onPreset: (p: Partial<Memory>) => void; onPhoto: (i: number) => void;
}) {
  const t = useT();
  const s = useStore();
  const [at, setAt] = useState(0);
  const name = (id: string | null) => world.profiles.find((p) => p.id === id)?.name ?? '';
  const memory = item.source === 'memory' ? world.memories.find((m) => m.id === item.ref) : undefined;
  const who = item.by ? fill(item.source === 'memory' ? t.memories.addedBy : t.memories.doneBy, { name: name(item.by) }) : '';
  const shown = item.photos[at] ?? null;
  const framed = shown != null && world.crew.frame_photo === shown;
  const frame = () => void s.run(async () => { await backend.updateCrew({ frame_photo: shown }); return true; }, t.memories.framedToast);

  return (
    <div className="mem-item">
      <button className="hud link-btn decide-back" onClick={onBack}><Icon name="chevron" size={14} className="flip" /> {t.memories.back}</button>
      {item.photos.length > 0 && (
        <div className="mem-photos" data-no-swipe onScroll={(e) => { const el = e.currentTarget; setAt(Math.round(el.scrollLeft / Math.max(1, el.clientWidth))); }}>
          {item.photos.map((p, n) => (
            <button key={p + n} className="mem-photo" onClick={() => onPhoto(n)} aria-label={fill(t.memories.photoOf, { i: n + 1, n: item.photos.length })}><Photo path={p} /></button>
          ))}
        </div>
      )}
      {item.photos.length > 1 && <div className="hud dim center mem-dots">{fill(t.memories.photoOf, { i: at + 1, n: item.photos.length })}</div>}
      <div className="row mem-tags">
        <span className={`stage-pill hud mem-kind k-${item.kind}`}><Icon name={itemIcon(item)} size={13} /> {item.source === 'memory' ? t.memories.kinds[item.kind] : t.memories.sources[item.source]}</span>
        {framed && <span className="hud dim"><Icon name="home" size={13} /> {t.memories.framed}</span>}
      </div>
      <div className="display mem-head">{itemTitle(item, t)}</div>
      <div className="hud dim">{dayRange(item)}{who ? ` · ${who}` : ''}</div>
      {item.source === 'decision' && item.detail && <div className="card mem-chose">{fill(t.memories.chose, { option: item.detail })}</div>}
      {item.note && <p className="mem-note">{item.note}</p>}
      {item.place && (
        <div className="row mem-placeline">
          <Icon name="pin" size={16} />
          <span className="grow ellipsis">{item.place.name || t.memories.pinned}</span>
          {item.place.lat != null && item.place.lng != null && (
            <button className="btn sm ghost" onClick={() => s.showOnMap(item.place!.lat!, item.place!.lng!)}><Icon name="map" size={15} /> {t.memories.showOnMap}</button>
          )}
        </div>
      )}
      <div className="col mem-actions">
        {shown && !framed && <button className="btn ghost block" onClick={frame}><Icon name="home" size={17} /> {t.memories.frame}</button>}
        {memory && <button className="btn block" onClick={() => onEdit(memory)}><Icon name="edit" size={16} /> {t.memories.editTitle}</button>}
        {item.source === 'mission' && item.ref && <button className="btn ghost block" onClick={() => s.openMission(item.ref)}><Icon name="target" size={16} /> {t.memories.openMission}</button>}
        {item.source !== 'memory' && (
          <button className="btn ghost block" onClick={() => onPreset({
            title: itemTitle(item, t).slice(0, 80), day: item.day, kind: item.kind, note: item.note.slice(0, 1000),
            photos: item.photos,
            place_name: item.place?.name ?? '', lat: item.place?.lat ?? null, lng: item.place?.lng ?? null,
          })}><Icon name="camera" size={16} /> {t.memories.addWords}</button>
        )}
      </div>
    </div>
  );
}

function Lightbox({ photos, i, title, world, onClose }: { photos: string[]; i: number; title: string; world: World; onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const [at, setAt] = useState(i);
  const p = photos[at];
  const framed = world.crew.frame_photo === p;
  return (
    <div className="lightbox mem-lightbox" onClick={onClose}>
      <Photo path={p} />
      <div className="lightbox-cap" onClick={(e) => e.stopPropagation()}>
        {title && <div className="display" style={{ fontSize: 22 }}>{title}</div>}
        <div className="row mem-lb-nav">
          {photos.length > 1 && <button className="icon-btn" aria-label="←" disabled={at === 0} onClick={() => setAt(at - 1)}><Icon name="chevron" className="flip" /></button>}
          {photos.length > 1 && <span className="hud dim">{fill(t.memories.photoOf, { i: at + 1, n: photos.length })}</span>}
          {photos.length > 1 && <button className="icon-btn" aria-label="→" disabled={at === photos.length - 1} onClick={() => setAt(at + 1)}><Icon name="chevron" /></button>}
        </div>
        {framed ? <div className="hud dim">{t.memories.framed}</div>
          : <button className="btn sm ghost" onClick={() => void s.run(async () => { await backend.updateCrew({ frame_photo: p }); return true; }, t.memories.framedToast)}><Icon name="home" size={15} /> {t.memories.frame}</button>}
      </div>
    </div>
  );
}

function EditView({ m, preset, world, uid, onDone, onBack }: {
  m: Memory | null; preset?: Partial<Memory>; world: World; uid: string; onDone: (id: string | null) => void; onBack: () => void;
}) {
  const t = useT();
  const s = useStore();
  const [busy, guard] = useBusy();
  const today = dayKey(Date.now());
  const start = { ...preset, ...m };
  const [title, setTitle] = useState(start.title ?? '');
  const [kind, setKind] = useState<MemoryKind>(start.kind ?? 'date');
  const [day, setDay] = useState(start.day ?? today);
  const [endDay, setEndDay] = useState(start.end_day ?? '');
  const [several, setSeveral] = useState(!!start.end_day);
  const [photos, setPhotos] = useState<string[]>(start.photos ?? []);
  const [placeName, setPlaceName] = useState(start.place_name ?? '');
  const [pin, setPin] = useState<{ lat: number; lng: number } | null>(start.lat != null && start.lng != null ? { lat: start.lat, lng: start.lng } : null);
  const [note, setNote] = useState(start.note ?? '');
  const [uploading, setUploading] = useState(0);
  const [err, setErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  const end = several && endDay && endDay > day ? endDay : null;
  const valid = title.trim().length > 0 && title.trim().length <= 80 && note.length <= 1000 && /^\d{4}-\d\d-\d\d$/.test(day) && uploading === 0;

  const addFiles = async (files: File[]) => {
    const room = MAX_MEMORY_PHOTOS - photos.length;
    if (files.length > room) setErr(fill(t.memories.tooMany, { max: MAX_MEMORY_PHOTOS }));
    else setErr('');
    const take = files.slice(0, Math.max(0, room));
    setUploading((n) => n + take.length);
    const done = markBusy();
    try {
      for (const f of take) {
        try {
          const path = await backend.uploadPhoto(await compressImage(f, 1600));
          setPhotos((ps) => (ps.length < MAX_MEMORY_PHOTOS ? [...ps, path] : ps));
        } catch (x) { setErr(friendlyError(x)); }
        setUploading((n) => n - 1);
      }
    } finally { done(); }
  };

  const pickOnMap = async () => {
    const back = s.tab;
    const p = await s.pickLocation(pin ?? s.position ?? null);
    s.setTab(back);
    if (p) { setPin({ lat: p.lat, lng: p.lng }); if (!placeName.trim()) setPlaceName(p.name.slice(0, 120)); }
  };

  const save = () => guard(async () => {
    if (!valid) return;
    const f = { title: title.trim(), note: note.trim(), day, end_day: end, kind, photos, place_name: placeName.trim(), lat: pin?.lat ?? null, lng: pin?.lng ?? null };
    const id = await s.run(async () => {
      if (m) { await backend.updateMemory(m.id, f); return m.id; }
      return backend.addMemory(f);
    }, m ? t.memories.saved : t.memories.added);
    if (!id) return;
    if (!m) {
      const partner = world.profiles.find((p) => p.id !== uid);
      const me = world.profiles.find((p) => p.id === uid);
      if (partner) s.notify(partner.id, (d) => pushText(d.push.memoryAdded, { name: me?.name ?? d.common.partner, title: f.title }), URL_MEMORIES, 'memory-' + id);
    }
    onDone(id);
  });
  const remove = () => guard(async () => {
    if (!m || !(await confirmAsk({ title: fill(t.memories.deleteTitle, { title: m.title }), body: t.memories.deleteBody, ok: t.common.delete }))) return;
    const ok = await s.run(async () => { await backend.deleteMemory(m.id); return true; }, t.memories.deleted);
    if (ok) onDone(null);
  });

  return (
    <div className="mem-edit">
      <button className="hud link-btn decide-back" onClick={onBack}><Icon name="chevron" size={14} className="flip" /> {m ? m.title : t.memories.back}</button>
      <div className="display" style={{ fontSize: 28, marginTop: 6 }}>{m ? t.memories.editTitle : t.memories.newTitle}</div>

      <div className="field" style={{ marginTop: 10 }}><label htmlFor="mem-title">{t.memories.what}</label>
        <input id="mem-title" className="input" data-autofocus={m || preset ? undefined : true} maxLength={80} placeholder={t.memories.whatPh} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>

      <div className="field"><label>{t.memories.kind}</label>
        <div className="chips mem-kinds" role="radiogroup" aria-label={t.memories.kind}>
          {MEMORY_KINDS.map((k) => (
            <button key={k} role="radio" aria-checked={kind === k} className={`chip ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}>
              <Icon name={MEMORY_ICON[k]} size={15} /> {t.memories.kinds[k]}
            </button>
          ))}
        </div>
      </div>

      <div className="field"><label>{t.memories.when}</label>
        <div className="seg mem-days">
          <button className={`seg-btn hud ${!several ? 'on' : ''}`} onClick={() => setSeveral(false)}>{t.memories.oneDay}</button>
          <button className={`seg-btn hud ${several ? 'on' : ''}`} onClick={() => setSeveral(true)}>{t.memories.severalDays}</button>
        </div>
        <div className="row mem-dates">
          <input className="input" type="date" aria-label={t.memories.when} value={day} onChange={(e) => setDay(e.target.value)} />
          {several && <>
            <span className="dim">–</span>
            <input className="input" type="date" aria-label={t.memories.until} min={day} value={endDay} onChange={(e) => setEndDay(e.target.value)} />
          </>}
        </div>
      </div>

      <div className="field"><label>{t.memories.photos} <span className="mute">· {fill(t.memories.photosN, { n: photos.length, max: MAX_MEMORY_PHOTOS })}</span></label>
        <input ref={file} type="file" accept="image/*" multiple hidden onChange={(e) => { const fs = [...(e.target.files ?? [])]; e.target.value = ''; if (fs.length) void addFiles(fs); }} />
        <div className="mem-edit-photos">
          {photos.map((p) => (
            <div key={p} className="mem-edit-photo">
              <Photo path={p} />
              <button className="icon-btn sm" aria-label={t.memories.removePhoto} onClick={() => setPhotos(photos.filter((x) => x !== p))}><Icon name="x" size={14} /></button>
            </div>
          ))}
          {Array.from({ length: uploading }, (_, n) => <div key={'u' + n} className="mem-edit-photo photo-loading" />)}
          {photos.length + uploading < MAX_MEMORY_PHOTOS && (
            <button className="mem-edit-add" onClick={() => file.current?.click()} aria-label={t.memories.addPhotos}><Icon name="cam" size={24} /><span className="hud">{t.memories.addPhotos}</span></button>
          )}
        </div>
        {err && <div className="err">{err}</div>}
      </div>

      <div className="field"><label>{t.memories.place}</label>
        {pin || placeName ? (
          <div className="card mem-place-edit">
            <input className="input" maxLength={120} aria-label={t.memories.placeName} placeholder={t.memories.placeName} value={placeName} onChange={(e) => setPlaceName(e.target.value)} />
            <div className="row mem-place-btns">
              <button className="btn sm ghost" onClick={() => void pickOnMap()}><Icon name="pin" size={15} /> {t.memories.pickOnMap}</button>
              <button className="btn sm ghost" onClick={() => { setPin(null); setPlaceName(''); }}><Icon name="x" size={15} /> {t.memories.removePlace}</button>
            </div>
          </div>
        ) : (
          <div className="col" style={{ gap: 8 }}>
            <button className="btn ghost block" onClick={() => void pickOnMap()}><Icon name="pin" size={17} /> {t.memories.pickOnMap}</button>
            {world.places.length > 0 && (
              <select className="input" aria-label={t.memories.ourPlaces} value="" onChange={(e) => {
                const pl = world.places.find((x) => x.id === e.target.value);
                if (pl) { setPin({ lat: pl.lat, lng: pl.lng }); setPlaceName(pl.name.slice(0, 120)); }
              }}>
                <option value="">{t.memories.ourPlaces}: {t.memories.choose}</option>
                {world.places.map((pl) => <option key={pl.id} value={pl.id}>{pl.name}</option>)}
              </select>
            )}
          </div>
        )}
      </div>

      <div className="field"><label htmlFor="mem-note">{t.memories.note}</label>
        <textarea id="mem-note" className="input" maxLength={1000} rows={3} placeholder={t.memories.notePh} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>

      {m ? (
        <div className="sheet-actions">
          <button className="btn bad" disabled={busy} onClick={remove}><Icon name="trash" size={16} /> {t.common.delete}</button>
          <button className="btn grow primary" disabled={!valid || busy} onClick={save}>{t.bank.saveChanges}</button>
        </div>
      ) : (
        <button className="btn block primary" style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>{t.memories.create}</button>
      )}
    </div>
  );
}

