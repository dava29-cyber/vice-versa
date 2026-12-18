// Settings, pushed over the tabs from the Phone's gear: seven groups of rows, like the phone's own settings.
// Notifications, privacy and deleting the account open as pages inside it; the profile opens as a sheet (the
// Phone's pencil opens the same one). Every control that used to sit at the bottom of the Phone lives here.
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useStore } from '../store';
import { backend } from '../backend';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { Group, PushHeader, Row } from '../components/ui';
import { confirmAsk } from '../components/Confirm';
import { enablePush, pushState, type PushState, isIos, isStandalone } from '../lib/push';
import { isMuted, setMuted, sfx } from '../lib/sound';
import { compressImage } from '../lib/image';
import { friendlyError } from '../lib/errors';
import { markBusy } from '../lib/updateGate';
import { useChatWallpaper } from '../lib/chatWallpaper';
import { LanguagePicker } from '../components/LanguagePicker';
import { LeaveCard, PrivacyBody } from './PrivacySheet';
import { NotifyBody } from './NotifySettings';
import { FeedbackBody, LeaveCoupleBody, RuleBody } from './settings/BetaPages';
import { setThemePref, THEME_PREFS, useTheme } from '../lib/theme';
import { collectChat, exportMine, levelOf } from '../game/privacy';
import { rankTitle } from '../game/progression';
import { RELATIONSHIP_MODES } from '../game/types';
import { fill, setLang, tr, useT } from '../i18n';

const COLORS = ['#ff7eb6', '#ffa26b', '#ffd47a', '#6ff2b2', '#6fe3e8', '#5ec8ff', '#b99bff', '#ffffff'];

type Page = null | 'notify' | 'privacy' | 'leave' | 'rule' | 'couple' | 'feedback';

/** Opens with ?privacy in the address straight on the privacy page; the address then forgets it. */
function startPage(): Page {
  const q = new URLSearchParams(location.search);
  if (!q.has('privacy') && !q.has('settings')) return null;
  const page = q.has('privacy') ? 'privacy' : null;
  q.delete('privacy'); q.delete('settings');
  history.replaceState(history.state, '', `${location.pathname}?${q.toString()}`);
  return page;
}

export function Settings() {
  const t = useT();
  const s = useStore();
  const { me, partner, world, totals } = s;
  const [page, setPage] = useState<Page>(startPage);
  const [profile, setProfile] = useState(false);
  const { pref: themePref } = useTheme();
  const [push, setPush] = useState<PushState>('off');
  const [muted, setMute] = useState(isMuted());
  const [wall, setWall] = useChatWallpaper();
  const scroller = useRef<HTMLDivElement>(null);
  const listTop = useRef(0);
  useEffect(() => { void pushState().then(setPush); }, []);

  const close = () => s.openSettings(false);
  const open = (p: Page) => { listTop.current = scroller.current?.scrollTop ?? 0; setPage(p); };
  const back = () => setPage(null);
  // the list comes back where it was left; a page starts at its top
  useEffect(() => { if (scroller.current) scroller.current.scrollTop = page ? 0 : listTop.current; }, [page]);
  // Escape: a sheet closes itself first, then a page, then Settings
  const state = useRef({ page, profile });
  state.current = { page, profile };
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || state.current.profile || document.querySelector('.confirm')) return;
      if (state.current.page) setPage(null); else s.openSettings(false);
    };
    addEventListener('keydown', k);
    return () => removeEventListener('keydown', k);
  }, [s]);

  if (!me || !world) return null;

  const titles: Record<Exclude<Page, null>, string> = { notify: t.activity.set.title, privacy: t.privacy.title, leave: t.settings.deleteAccount, rule: t.beta.ruleTitle, couple: t.beta.leaveRow, feedback: t.beta.feedbackRow };
  const demo = backend.mode === 'demo';

  async function download() {
    // the chat is not in the world: read all of it first (a failure leaves it out rather than blocking the download)
    const chat = await collectChat((before, limit) => backend.chatPage(before, limit)).catch(() => []);
    const data = exportMine(s.world!, me!.id, new Date(), chat);
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `vice-versa-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
  }

  let body: ReactNode;
  if (page === 'notify') body = <NotifyBody page />;
  else if (page === 'privacy') body = <PrivacyBody page />;
  else if (page === 'rule') body = <RuleBody />;
  else if (page === 'couple') body = <LeaveCoupleBody onDownload={() => void download()} />;
  else if (page === 'feedback') body = <FeedbackBody onSent={back} />;
  else if (page === 'leave') body = <div className="page-body"><p className="dim settings-lead">{partner ? fill(t.privacy.deleteCommon, { name: partner.name }) : t.privacy.deleteAlone}</p><LeaveCard startOpen /></div>;
  else body = (
    <div className="settings-list">
      <Group label={t.settings.groups.profile} className="settings-group" data-group="profile">
        <Row className="profile-row" lead={<Avatar p={me} size={44} />} title={me.name}
          detail={me.title || rankTitle(totals?.level.level ?? 1)} chevron onClick={() => setProfile(true)} />
        {demo && <Row icon="users" title={fill(t.phone.demoPlayAs, { name: partner?.name ?? t.common.partner })} onClick={() => backend.switchPlayer?.()} />}
        <Row icon="logout" tone="bad" className="signout-row" title={demo ? t.phone.resetDemo : t.phone.signOut}
          onClick={() => void confirmAsk(demo ? { title: t.phone.resetTitle, ok: t.phone.reset } : { title: t.phone.signOutTitle, body: t.phone.signOutBody, ok: t.phone.signOut }).then((ok) => { if (ok) void backend.signOut(); })} />
      </Group>

      <Group label={t.settings.groups.couple} className="settings-group" data-group="couple" footer={t.privacy.modeHint}>
        <CrewForm />
        <Row icon="heart" className="rule-row" title={t.beta.ruleTitle}
          detail={world.crew.after_breakup_proposal ? fill(world.crew.after_breakup_by === me.id ? t.beta.ruleProposedByMe : t.beta.ruleProposedByPartner,
            { name: partner?.name ?? t.common.partner, rule: t.beta.rules[world.crew.after_breakup_proposal] }) : t.beta.rules[world.crew.after_breakup ?? 'stays']}
          chevron onClick={() => open('rule')} />
      </Group>

      <Group label={t.settings.groups.notify} className="settings-group" data-group="notify">
        <Row icon="bell" title={t.phone.push} detail={pushStateText(push)}
          control={push === 'off' ? <button className="btn sm primary" onClick={async () => setPush(await enablePush(backend))}>{t.phone.enable}</button>
            : push === 'on' ? <span className="toggle on" aria-hidden="true" /> : undefined} />
        <Row icon="settings" className="notify-row" title={t.settings.notifyRow} detail={t.activity.set.rowHint} chevron onClick={() => open('notify')} />
      </Group>

      <Group label={t.settings.groups.privacy} className="settings-group" data-group="privacy">
        <Row icon="shield" tint="var(--cyan)" className="privacy-row" title={t.privacy.title}
          detail={fill(t.privacy.rowHint, { level: t.privacy.levels[levelOf(me)] })} chevron onClick={() => open('privacy')} />
      </Group>

      <Group label={t.settings.groups.appearance} className="settings-group" data-group="appearance">
        <div className="row-item row-stack">
          <div className="seg theme-seg" role="radiogroup" aria-label={t.settings.appearance}>
            {THEME_PREFS.map((p) => (
              <button key={p} type="button" role="radio" aria-checked={themePref === p} className={`seg-btn ${themePref === p ? 'on' : ''}`} onClick={() => setThemePref(p)}>
                <Icon name={p === 'dark' ? 'moon' : p === 'light' ? 'sun' : 'phone'} size={16} /> {t.settings.themes[p]}
              </button>
            ))}
          </div>
          <div className="row-detail">{t.settings.appearanceHint}</div>
        </div>
        <Row icon="chat" title={t.settings.wallpaper} detail={t.settings.wallpaperHint} className="wall-row"
          control={<Switch on={wall} label={t.settings.wallpaper} onChange={setWall} />} />
        <Row icon={muted ? 'mute' : 'sound'} title={t.phone.sound} className="sound-row"
          control={<Switch on={!muted} label={t.phone.sound} onChange={(on) => { setMuted(!on); setMute(!on); if (on) sfx.cash(); }} />} />
      </Group>

      <Group label={t.settings.groups.language} className="settings-group" data-group="language" footer={t.settings.languageHint}>
        <div className="row-item row-stack">
          <LanguagePicker onPick={(code) => { void setLang(code); void s.run(() => backend.updateProfile({ locale: code })); }} />
        </div>
      </Group>

      <Group label={t.settings.groups.data} className="settings-group" data-group="data">
        <Row icon="download" tint="var(--green)" className="export-row" title={t.settings.export} detail={t.settings.exportHint} onClick={download} />
        <Row icon="logout" tone="bad" className="leave-couple-row" title={t.beta.leaveRow} detail={t.beta.leaveRowHint} chevron onClick={() => open('couple')} />
        <Row icon="trash" tone="bad" className="leave-row" title={t.settings.deleteAccount} chevron onClick={() => open('leave')} />
      </Group>

      <Group label={t.beta.feedbackRow} className="settings-group" data-group="feedback">
        <Row icon="chat" tint="var(--cyan)" className="feedback-row" title={t.beta.feedbackRow} detail={t.beta.feedbackHint} chevron onClick={() => open('feedback')} />
      </Group>

      <div className="settings-version">VICE VERSA · {demo ? t.phone.footerDemo : t.phone.footerLive} · {fill(t.phone.version, { v: __BUILD__ })}</div>
    </div>
  );

  return (
    <div className="settings" role="dialog" aria-label={t.settings.title}>
      {page
        ? <PushHeader title={titles[page]} onBack={back} backLabel={t.settings.title} />
        : <PushHeader title={t.settings.title} onBack={close} backLabel={t.common.back} />}
      <div className="settings-body" ref={scroller} key={page ?? 'list'}>{body}</div>
      {profile && <EditProfile onClose={() => setProfile(false)} />}
    </div>
  );
}

/** An on/off switch with a full 44 px target. */
export function Switch({ on, label, onChange }: { on: boolean; label: string; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} className="switch" onClick={() => onChange(!on)}>
      <span className={`toggle ${on ? 'on' : ''}`} />
    </button>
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

/** The couple: crew name and the day it started (saved together), and how you live (saved on tap). */
function CrewForm() {
  const t = useT();
  const s = useStore();
  const crew = s.world!.crew;
  const [name, setName] = useState(crew.name);
  const [date, setDate] = useState(crew.started_on ?? '');
  const dirty = name !== crew.name || date !== (crew.started_on ?? '');
  return (
    <>
      <div className="row-item row-stack crew-form">
        <div className="crew-fields">
          <div className="field"><label htmlFor="crew-name">{t.phone.crewName}</label><input id="crew-name" className="input" value={name} maxLength={30} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label htmlFor="crew-date">{t.phone.togetherSince}</label><input id="crew-date" type="date" className="input" value={date} onChange={(e) => setDate(e.target.value)} /></div>
        </div>
        {dirty && <button className="btn sm primary crew-save" onClick={() => s.run(() => backend.updateCrew({ name: name.trim() || t.phone.defaultCrew, started_on: date || null }), t.calendar.saved)}>{t.common.save}</button>}
      </div>
      <div className="row-item row-stack">
        <div className="row-detail" id="mode-label">{t.privacy.modeTitle}</div>
        <div className="seg mode-seg" role="radiogroup" aria-labelledby="mode-label">
          {RELATIONSHIP_MODES.map((m) => (
            <button key={m} type="button" role="radio" aria-checked={crew.mode === m} className={`seg-btn ${crew.mode === m ? 'on' : ''}`}
              onClick={() => { if (crew.mode !== m) void s.run(() => backend.updateCrew({ mode: m }), t.calendar.saved); }}>
              {t.privacy.modes[m]}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

/** The profile sheet: photo (change or remove), name, title and blip colour. From Settings and the Phone's pencil. */
export function EditProfile({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const me = s.me!;
  const [name, setName] = useState(me.name);
  const [title, setTitle] = useState(me.title);
  const [color, setColor] = useState(me.color);
  const [avatar, setAvatar] = useState<string | null>(me.avatar_path);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const file = useRef<HTMLInputElement>(null);
  async function pick(f: File | undefined) {
    if (!f) return;
    setBusy(true); setErr('');
    const done = markBusy();
    try { setAvatar(await backend.uploadPhoto(await compressImage(f, 512))); }
    catch (x) { setErr(friendlyError(x)); }
    finally { setBusy(false); done(); }
  }
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body profile-sheet">
        <h2 className="display sheet-title">{t.phone.character}</h2>
        <div className="profile-photo">
          <Avatar p={{ name: name || me.name, color, avatar_path: avatar }} size={88} />
          <div className="profile-photo-actions">
            <input ref={file} type="file" accept="image/*" hidden data-photo-input onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; void pick(f); }} />
            <button className="btn sm ghost photo-change" disabled={busy} onClick={() => file.current?.click()}>
              <Icon name="cam" size={16} /> {busy ? t.photo.uploading : t.settings.changePhoto}
            </button>
            {avatar && <button className="btn sm ghost photo-remove" disabled={busy} onClick={() => setAvatar(null)}><Icon name="trash" size={16} /> {t.settings.removePhoto}</button>}
            <div className="row-detail">{t.settings.photoHint}</div>
          </div>
        </div>
        {err && <div className="err">{err}</div>}
        <div className="col">
          <div className="field"><label htmlFor="me-name">{t.phone.name}</label><input id="me-name" className="input" maxLength={20} value={name} onChange={(e) => setName(e.target.value)} /></div>
          <div className="field"><label htmlFor="me-title">{t.phone.title}</label><input id="me-title" className="input" maxLength={30} placeholder={t.phone.titlePh} value={title} onChange={(e) => setTitle(e.target.value)} /></div>
          <div className="field"><label>{t.phone.blip}</label>
            <div className="chips">{COLORS.map((c) => <button key={c} type="button" className={`swatch ${color === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setColor(c)} aria-label={c} aria-pressed={color === c} />)}</div>
          </div>
          <button className="btn primary block" disabled={!name.trim() || busy} onClick={async () => { await s.run(() => backend.updateProfile({ name: name.trim(), title: title.trim(), color, avatar_path: avatar }), t.phone.profileSaved); onClose(); }}>{t.common.save}</button>
        </div>
      </div>
    </Sheet>
  );
}
