import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { backend } from '../backend';
import { Sheet } from '../components/Sheet';
import { Icon } from '../components/Icon';
import { confirmAsk } from '../components/Confirm';
import { searchPlaces, type PlaceResult } from '../lib/mapStyle';
import { deviceTimeZone, exportMine, levelOf, roundCity } from '../game/privacy';
import { LOCATION_LEVELS, type LocationLevel } from '../game/types';
import { fill, useT } from '../i18n';

/** Settings → Privacy, as a page (Settings gives the title): what the app keeps, who sees it, how precisely
 *  you share where you are, your city and clock, and your data to take away or delete. */
export function PrivacyBody({ page }: { page?: boolean }) {
  const t = useT();
  const s = useStore();
  const me = s.me!;
  const partnerName = s.partner?.name ?? t.common.partner;
  const level = levelOf(me);

  const pickLevel = usePickLevel();

  function download() {
    const data = exportMine(s.world!, me.id);
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `vice-versa-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  return (
      <div className={`${page ? 'page-body' : 'sheet-body'} privacy`}>
        {!page && <div className="display" style={{ fontSize: 30 }}>{t.privacy.title}</div>}
        <p className="dim" style={{ marginTop: 4 }}>{t.privacy.intro}</p>

        <div className="section-title">{t.privacy.whereTitle}</div>
        <LevelCards level={level} onPick={(l) => void pickLevel(l, level)} />
        <p className="mute privacy-note">{t.privacy.noHistory}</p>

        <CityPicker />

        <div className="section-title">{t.privacy.clockTitle}</div>
        <div className="card row" style={{ gap: 10 }}>
          <Icon name="clock" />
          <div className="grow">
            <div style={{ fontWeight: 600 }}>{me.time_zone ?? deviceTimeZone() ?? '—'}</div>
            <div className="dim" style={{ fontSize: 13 }}>{t.privacy.clockHint}</div>
          </div>
        </div>

        <div className="section-title">{t.privacy.keepTitle}</div>
        <ul className="privacy-list">
          {t.privacy.keep.map((line, i) => <li key={i}>{fill(line, { name: partnerName })}</li>)}
        </ul>

        <div className="section-title">{t.privacy.dataTitle}</div>
        <div className="col" style={{ gap: 8 }}>
          <button className="btn ghost block" onClick={download}><Icon name="download" size={18} /> {t.privacy.download}</button>
          <p className="mute privacy-note">{t.privacy.downloadHint}</p>
          <LeaveCard />
          {backend.mode === 'demo' && <p className="mute privacy-note">{t.privacy.deleteDemo}</p>}
        </div>
      </div>
  );
}

function CityPicker() {
  const t = useT();
  const s = useStore();
  const me = s.me!;
  const [q, setQ] = useState('');
  const [results, setResults] = useState<PlaceResult[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setResults([]); return; }
    const id = setTimeout(async () => {
      setBusy(true);
      try { setResults(await searchPlaces(query)); } catch { setResults([]); } finally { setBusy(false); }
    }, 400);
    return () => clearTimeout(id);
  }, [q]);

  async function choose(r: PlaceResult) {
    const p = roundCity({ lat: r.lat, lng: r.lng });
    setQ(''); setResults([]);
    await s.run(() => backend.updateProfile({ city: r.name.slice(0, 80), city_lat: p.lat, city_lng: p.lng }), t.privacy.saved);
  }

  return (
    <>
      <div className="section-title">{t.privacy.cityTitle}</div>
      <div className="card col" style={{ gap: 8 }}>
        <div className="row" style={{ gap: 10 }}>
          <Icon name="pin" />
          <div className="grow" style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600 }}>{me.city || t.privacy.cityNone}</div>
            <div className="dim" style={{ fontSize: 13 }}>{t.privacy.cityHint}</div>
          </div>
          {me.city && (
            <button className="btn sm ghost" onClick={() => void s.run(() => backend.updateProfile({ city: '', city_lat: null, city_lng: null }), t.privacy.saved)}>{t.privacy.cityClear}</button>
          )}
        </div>
        <input className="input" value={q} placeholder={t.privacy.cityPh} aria-label={t.privacy.cityPh} onChange={(e) => setQ(e.target.value)} />
        {busy && <div className="mute" style={{ fontSize: 13 }}>{t.privacy.searching}</div>}
        {results.map((r, i) => (
          <button key={i} className="city-result" onClick={() => void choose(r)}>
            <span style={{ fontWeight: 600 }}>{r.name}</span>
            {r.detail && <span className="dim">{r.detail}</span>}
          </button>
        ))}
      </div>
    </>
  );
}

/** Choosing how precisely to share: asks before precise, starts the location watch when needed, and
 *  marks the choice as made (location_chosen), so the one-time question does not come back. */
function usePickLevel() {
  const t = useT();
  const s = useStore();
  return async (next: LocationLevel, current: LocationLevel | null): Promise<boolean> => {
    if (next === current && s.me?.location_chosen !== false) return true;
    if (next === 'precise') {
      const ok = await confirmAsk({ title: t.privacy.preciseAskTitle, body: fill(t.privacy.preciseAskBody, { name: s.partner?.name ?? t.common.partner }), ok: t.privacy.preciseAskOk, tone: 'primary' });
      if (!ok) return false;
    }
    if (next !== 'city') s.startLocation();
    const ok = await s.run(async () => { await backend.updateProfile({ location_level: next, location_chosen: true }); return true; }, t.privacy.saved);
    return !!ok;
  };
}

function LevelCards({ level, onPick }: { level: LocationLevel | null; onPick: (l: LocationLevel) => void }) {
  const t = useT();
  const s = useStore();
  const partnerName = s.partner?.name ?? t.common.partner;
  return (
    <div className="col" role="radiogroup" aria-label={t.privacy.whereTitle} style={{ gap: 8 }}>
      {LOCATION_LEVELS.map((l) => (
        <button key={l} role="radio" aria-checked={level === l} className={`level-card card ${level === l ? 'on' : ''}`} data-level={l} onClick={() => onPick(l)}>
          <Icon name={l === 'city' ? 'eye-off' : l === 'approx' ? 'target' : 'locate'} />
          <span className="grow">
            <span className="level-name">{t.privacy.levels[l]}</span>
            <span className="dim level-hint">{fill(t.privacy.levelHints[l], { name: partnerName })}</span>
          </span>
          <span className={`radio ${level === l ? 'on' : ''}`} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

/** Asked once (after an update, or after joining): how precisely to share. Nothing is preselected, and
 *  until a choice is made the server shares nothing (location_level 'city'). */
export function LocationAsk() {
  const t = useT();
  const s = useStore();
  const pick = usePickLevel();
  const [later, setLater] = useState(false);
  if (later || !s.me || s.me.location_chosen !== false || !s.partner) return null;
  return (
    <Sheet onClose={() => setLater(true)}>
      <div className="sheet-body location-ask">
        <div className="display" style={{ fontSize: 28 }}>{fill(t.privacy.askTitle, { name: s.partner.name })}</div>
        <p className="dim" style={{ margin: '6px 0 12px' }}>{t.privacy.askBody}</p>
        <LevelCards level={null} onPick={(l) => void pick(l, null)} />
        <p className="mute privacy-note">{t.privacy.noHistory}</p>
        <button className="btn ghost block" style={{ marginTop: 10 }} onClick={() => setLater(true)}>{t.privacy.askLater}</button>
      </div>
    </Sheet>
  );
}

/** Delete my account: first what stays with the partner (asked now, not at sign-up), then DELETE typed out. */
export function LeaveCard({ startOpen }: { startOpen?: boolean } = {}) {
  const t = useT();
  const s = useStore();
  const partner = s.partner;
  const [open, setOpen] = useState(!!startOpen);
  const [keep, setKeep] = useState<boolean | null>(null);
  const [typed, setTyped] = useState('');
  const demo = backend.mode === 'demo';
  if (!open) return <button className="btn bad block" onClick={() => setOpen(true)}><Icon name="trash" size={18} /> {t.privacy.deleteBtn}</button>;
  const name = partner?.name ?? t.common.partner;
  const ready = (keep !== null || !partner) && typed.trim().toUpperCase() === 'DELETE';
  async function go() {
    if (!ready || demo) return;
    if (!(await confirmAsk({ title: t.privacy.deleteTitle, body: partner ? fill(t.privacy.deleteCommon, { name }) : t.privacy.deleteAlone, ok: t.privacy.deleteOk, tone: 'bad' }))) return;
    await s.run(() => backend.deleteAccount(!!partner && keep === true));
  }
  return (
    <div className="card leave-card col" style={{ gap: 10 }}>
      <div className="display" style={{ fontSize: 22 }}>{t.privacy.deleteTitle}</div>
      {partner && (<>
        <div className="section-title" style={{ margin: 0 }}>{fill(t.privacy.deleteChoice, { name })}</div>
        <div className="col" role="radiogroup" aria-label={fill(t.privacy.deleteChoice, { name })} style={{ gap: 8 }}>
          {([true, false] as const).map((k) => (
            <button key={String(k)} role="radio" aria-checked={keep === k} className={`level-card card ${keep === k ? 'on' : ''}`} data-keep={k ? 'partner' : 'none'} onClick={() => setKeep(k)}>
              <Icon name={k ? 'heart' : 'trash'} />
              <span className="grow">
                <span className="level-name">{fill(k ? t.privacy.keepShared : t.privacy.removeShared, { name })}</span>
                <span className="dim level-hint">{fill(k ? t.privacy.keepSharedHint : t.privacy.removeSharedHint, { name })}</span>
              </span>
              <span className={`radio ${keep === k ? 'on' : ''}`} aria-hidden="true" />
            </button>
          ))}
        </div>
      </>)}
      <p className="dim" style={{ fontSize: 14, margin: 0 }}>{partner ? fill(t.privacy.deleteCommon, { name }) : t.privacy.deleteAlone}</p>
      <div className="field" style={{ margin: 0 }}>
        <label htmlFor="leave-type">{t.privacy.deleteType}</label>
        <input id="leave-type" className="input" placeholder="DELETE" maxLength={12} autoCapitalize="characters" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
      </div>
      {partner && keep === null && typed.trim() && <div className="mute" style={{ fontSize: 13 }}>{t.privacy.deletePick}</div>}
      {demo ? <p className="mute privacy-note" style={{ margin: 0 }}>{t.privacy.deleteDemoFinal}</p> : null}
      <div className="sheet-actions" style={{ marginTop: 0 }}>
        <button className="btn ghost" onClick={() => { setOpen(false); setKeep(null); setTyped(''); }}>{t.common.cancel}</button>
        <button className="btn bad grow" disabled={!ready || demo} onClick={() => void go()}>{t.privacy.deleteOk}</button>
      </div>
    </div>
  );
}
