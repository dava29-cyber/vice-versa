import { useEffect, useState } from 'react';
import { useStore } from '../store';
import { backend } from '../backend';
import { Sheet } from '../components/Sheet';
import { Icon } from '../components/Icon';
import { askText, confirmAsk } from '../components/Confirm';
import { searchPlaces, type PlaceResult } from '../lib/mapStyle';
import { deviceTimeZone, exportMine, levelOf, roundCity } from '../game/privacy';
import { LOCATION_LEVELS, type LocationLevel } from '../game/types';
import { fill, useT } from '../i18n';

/** Settings → Privacy: what the app keeps, who sees it, how precisely you share where you are,
 *  your city and clock, and your data to take away or delete. */
export function PrivacySheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const me = s.me!;
  const partnerName = s.partner?.name ?? t.common.partner;
  const level = levelOf(me);

  async function pickLevel(next: LocationLevel) {
    if (next === level) return;
    if (next === 'precise') {
      const ok = await confirmAsk({ title: t.privacy.preciseAskTitle, body: fill(t.privacy.preciseAskBody, { name: partnerName }), ok: t.privacy.preciseAskOk, tone: 'primary' });
      if (!ok) return;
    }
    if (next !== 'city') s.startLocation();
    await s.run(() => backend.updateProfile({ location_level: next }), t.privacy.saved);
  }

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

  async function deleteAccount() {
    const typed = await askText({
      title: t.privacy.deleteTitle,
      body: fill(t.privacy.deleteBody, { name: partnerName }),
      ok: t.privacy.deleteOk,
      tone: 'bad',
      input: { label: t.privacy.deleteType, placeholder: 'DELETE', max: 12 },
    });
    if (typed === null) return;
    if (typed.trim().toUpperCase() !== 'DELETE') { s.toast(t.privacy.deleteMismatch, 'bad'); return; }
    await s.run(() => backend.deleteAccount());
  }

  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body privacy">
        <div className="display" style={{ fontSize: 30 }}>{t.privacy.title}</div>
        <p className="dim" style={{ marginTop: 4 }}>{t.privacy.intro}</p>

        <div className="section-title">{t.privacy.whereTitle}</div>
        <div className="col" role="radiogroup" aria-label={t.privacy.whereTitle} style={{ gap: 8 }}>
          {LOCATION_LEVELS.map((l) => (
            <button key={l} role="radio" aria-checked={level === l} className={`level-card card ${level === l ? 'on' : ''}`} onClick={() => void pickLevel(l)}>
              <Icon name={l === 'city' ? 'home' : l === 'approx' ? 'target' : 'locate'} />
              <span className="grow">
                <span className="level-name">{t.privacy.levels[l]}</span>
                <span className="dim level-hint">{fill(t.privacy.levelHints[l], { name: partnerName })}</span>
              </span>
              <span className={`radio ${level === l ? 'on' : ''}`} aria-hidden="true" />
            </button>
          ))}
        </div>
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
          {backend.mode !== 'demo' && (
            <button className="btn bad block" onClick={() => void deleteAccount()}><Icon name="trash" size={18} /> {t.privacy.deleteBtn}</button>
          )}
          {backend.mode === 'demo' && <p className="mute privacy-note">{t.privacy.deleteDemo}</p>}
        </div>
      </div>
    </Sheet>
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
