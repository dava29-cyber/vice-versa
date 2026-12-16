// Settings, pushed over the Phone from its gear: notifications, privacy, sound, language, appearance, the couple,
// and signing out. Everything here used to sit at the bottom of the Phone screen.
import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store';
import { backend } from '../backend';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { PushHeader } from '../components/ui';
import { confirmAsk } from '../components/Confirm';
import { PhotoInput } from '../components/PhotoInput';
import { enablePush, pushState, type PushState, isIos, isStandalone } from '../lib/push';
import { isMuted, setMuted, sfx } from '../lib/sound';
import { LanguagePicker } from '../components/LanguagePicker';
import { PrivacySheet } from './PrivacySheet';
import { NotifySettings } from './NotifySettings';
import { setThemePref, THEME_PREFS, useTheme } from '../lib/theme';
import { levelOf } from '../game/privacy';
import { RELATIONSHIP_MODES } from '../game/types';
import { fill, setLang, tr, useT } from '../i18n';

const COLORS = ['#ff7eb6', '#ffa26b', '#ffd47a', '#6ff2b2', '#6fe3e8', '#5ec8ff', '#b99bff', '#ffffff'];

export function Settings({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const { me, partner } = s;
  const { pref: themePref, theme } = useTheme();
  const [notifySet, setNotifySet] = useState(false);
  const [privacy, setPrivacy] = useState(() => {
    const q = new URLSearchParams(location.search);
    if (!q.has('privacy')) return false;
    q.delete('privacy');
    history.replaceState(history.state, '', `${location.pathname}?${q.toString()}`);
    return true;
  });
  const [push, setPush] = useState<PushState>('off');
  const [muted, setMute] = useState(isMuted());
  useEffect(() => { void pushState().then(setPush); }, []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape' && !notifySet && !privacy) onClose(); };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [onClose, notifySet, privacy]);
  if (!me) return null;

  // over the tabs, like the chat: outside the Phone's scroller, under the app's cutscenes and sheets
  return createPortal(
    <div className="settings" role="dialog" aria-label={t.settings.title}>
      <PushHeader title={t.settings.title} onBack={onClose} backLabel={t.common.back} />
      <div className="settings-body">
        <div className="col settings-list">
          <div className="toggle-row">
            <Icon name="bell" />
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.phone.push}</div><div className="dim" style={{ fontSize: 14 }}>{pushStateText(push)}</div></div>
            {push === 'off' && <button className="btn sm primary" onClick={async () => setPush(await enablePush(backend))}>{t.phone.enable}</button>}
            {push === 'on' && <span className="toggle on" />}
          </div>
          <button className="toggle-row notify-row" onClick={() => setNotifySet(true)}>
            <Icon name="settings" />
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.activity.set.title}</div><div className="dim" style={{ fontSize: 14 }}>{t.activity.set.rowHint}</div></div>
            <Icon name="chevron" />
          </button>
          <button className="toggle-row privacy-row" onClick={() => setPrivacy(true)}>
            <Icon name="shield" />
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.privacy.title}</div><div className="dim" style={{ fontSize: 14 }}>{fill(t.privacy.rowHint, { level: t.privacy.levels[levelOf(me)] })}</div></div>
            <Icon name="chevron" />
          </button>
          <button className="toggle-row" onClick={() => { setMuted(!muted); setMute(!muted); if (muted) sfx.cash(); }}>
            <Icon name={muted ? 'mute' : 'sound'} />
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.phone.sound}</div></div>
            <span className={`toggle ${!muted ? 'on' : ''}`} />
          </button>
          <div className="lang-row">
            <div className="toggle-row">
              <Icon name="lang" />
              <div className="grow"><div style={{ fontWeight: 600 }}>{t.settings.language}</div><div className="dim" style={{ fontSize: 14 }}>{t.settings.languageHint}</div></div>
            </div>
            <LanguagePicker onPick={(code) => { void setLang(code); void s.run(() => backend.updateProfile({ locale: code })); }} />
          </div>
          <div className="lang-row">
            <div className="toggle-row">
              <Icon name={theme === 'light' ? 'sun' : 'moon'} />
              <div className="grow"><div style={{ fontWeight: 600 }}>{t.settings.appearance}</div><div className="dim" style={{ fontSize: 14 }}>{t.settings.appearanceHint}</div></div>
            </div>
            <div className="chips" role="radiogroup" aria-label={t.settings.appearance}>
              {THEME_PREFS.map((p) => (
                <button key={p} role="radio" aria-checked={themePref === p} className={`chip ${themePref === p ? 'on' : ''}`} onClick={() => setThemePref(p)}>
                  <Icon name={p === 'dark' ? 'moon' : p === 'light' ? 'sun' : 'phone'} size={16} /> {t.settings.themes[p]}
                </button>
              ))}
            </div>
          </div>
          <CrewSettings />
          {backend.mode === 'demo' && (
            <button className="btn ghost block" onClick={() => backend.switchPlayer?.()}><Icon name="users" size={18} /> {fill(t.phone.demoPlayAs, { name: partner?.name ?? t.common.partner })}</button>
          )}
          <button className="btn bad block" onClick={() => void confirmAsk(backend.mode === 'demo' ? { title: t.phone.resetTitle, ok: t.phone.reset } : { title: t.phone.signOutTitle, body: t.phone.signOutBody, ok: t.phone.signOut }).then((ok) => { if (ok) void backend.signOut(); })}>
            <Icon name="logout" size={18} /> {backend.mode === 'demo' ? t.phone.resetDemo : t.phone.signOut}
          </button>
          <div className="mute hud center settings-version">VICE VERSA · {backend.mode === 'demo' ? t.phone.footerDemo : t.phone.footerLive} · {fill(t.phone.version, { v: __BUILD__ })}</div>
        </div>
      </div>
      {privacy && <PrivacySheet onClose={() => setPrivacy(false)} />}
      {notifySet && <NotifySettings onClose={() => setNotifySet(false)} />}
    </div>,
    document.querySelector('.app') ?? document.body,
  );
}

function pushStateText(p: PushState): string {
  const t = tr().phone;
  switch (p) {
    case 'on': return t.pushOn;
    case 'off': return t.pushOff;
    case 'blocked': return t.pushBlocked;
    case 'needs-install': return isIos() && !isStandalone() ? t.pushInstall : t.pushNA;
    case 'no-key': return backend.mode === 'demo' ? t.pushDemo : t.pushNoKey;
    default: return t.pushUnsupported;
  }
}

function CrewSettings() {
  const t = useT();
  const s = useStore();
  const crew = s.world!.crew;
  const [name, setName] = useState(crew.name);
  const [date, setDate] = useState(crew.started_on ?? '');
  const dirty = name !== crew.name || date !== (crew.started_on ?? '');
  return (
    <div className="card col" style={{ gap: 8 }}>
      <div className="row" style={{ gap: 8, flexWrap: 'wrap' }}>
        <div className="field grow" style={{ minWidth: 140 }}><label>{t.phone.crewName}</label><input className="input" value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="field grow" style={{ minWidth: 140 }}><label>{t.phone.togetherSince}</label><input type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
      </div>
      {dirty && <button className="btn sm primary" onClick={() => s.run(() => backend.updateCrew({ name: name.trim() || t.phone.defaultCrew, started_on: date || null }), t.calendar.saved)}>{t.common.save}</button>}
      <div className="field">
        <label id="mode-label">{t.privacy.modeTitle}</label>
        <div className="chips" role="radiogroup" aria-labelledby="mode-label">
          {RELATIONSHIP_MODES.map((m) => (
            <button key={m} role="radio" aria-checked={crew.mode === m} className={`chip ${crew.mode === m ? 'on' : ''}`}
              onClick={() => { if (crew.mode !== m) void s.run(() => backend.updateCrew({ mode: m }), t.calendar.saved); }}>
              {t.privacy.modes[m]}
            </button>
          ))}
        </div>
        <div className="dim" style={{ fontSize: 14 }}>{t.privacy.modeHint}</div>
      </div>
    </div>
  );
}

/** The profile sheet: photo, name, title and blip colour. Opened from the Phone's pencil (and Settings). */
export function EditProfile({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const me = s.me!;
  const [name, setName] = useState(me.name);
  const [title, setTitle] = useState(me.title);
  const [color, setColor] = useState(me.color);
  const [avatar, setAvatar] = useState<string | null>(me.avatar_path);
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <div className="display" style={{ fontSize: 28 }}>{t.phone.character}</div>
        <div className="col" style={{ marginTop: 12 }}>
          <div className="row"><Avatar p={{ name, color, avatar_path: avatar }} size={64} />
            <div className="grow"><PhotoInput value={null} onChange={(p) => p && setAvatar(p)} label={t.phone.newPhoto} maxDim={512} /></div></div>
          <div className="field"><label>{t.phone.name}</label><input className="input" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label>{t.phone.title}</label><input className="input" maxLength={30} placeholder={t.phone.titlePh} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="field"><label>{t.phone.blip}</label>
            <div className="chips">{COLORS.map((c) => <button key={c} className={`swatch ${color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} />)}</div>
          </div>
          <button className="btn primary block" disabled={!name.trim()} onClick={async () => { await s.run(() => backend.updateProfile({ name: name.trim(), title: title.trim(), color, avatar_path: avatar }), t.phone.profileSaved); onClose(); }}>{t.common.save}</button>
        </div>
      </div>
    </Sheet>
  );
}
