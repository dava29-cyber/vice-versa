// V, the optional AI companion, as a contact in the in-game phone. Its own full screen: the first meeting (what V
// sees and where words go), an optional look, the list of conversations, a conversation, and V's settings.
// The couple's own chat is listed only as a locked line: V can't open it.
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { backend } from '../../backend';
import { useStore } from '../../store';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/Sheet';
import { Group, Row } from '../../components/ui';
import { confirmAsk } from '../../components/Confirm';
import { Avatar } from '../../components/Avatar';
import { Switch } from '../Settings';
import { fill, useT } from '../../i18n';
import { fmtDate } from '../../i18n/format';
import { DEFAULT_LOOK, vAvatarUrl, vFaceUrl, type VLook } from '../../art/vAvatar';
import type { HistoryDays, VBackend, VCrew, VReminder, VSettings, VShared, VThread } from '../../v/types';
import { VLookEditor } from './VLook';
import { VThreadView } from './VThread';

type View = { k: 'intro' } | { k: 'look'; shared: boolean; first: boolean } | { k: 'list' } | { k: 'thread'; id: string } | { k: 'settings' };
const DAYS: HistoryDays[] = [1, 7, 30, 90];
/** Where the couple chat and sheets live too, so V's own sheets stack above it. */
const vRoot = () => document.querySelector('.app') ?? document.body;

/** For the phone's contact row: whether V is on, and my V's look. */
export function useVSummary(): { enabled: boolean; look: VLook } | null {
  const vb = backend.v;
  const [s, setS] = useState<{ enabled: boolean; look: VLook } | null>(null);
  const [up, setUp] = useState(false);
  useEffect(() => {
    if (!vb) return;
    let live = true;
    void vb.available().then((ok) => { if (live) setUp(ok); });
    const load = () => vb.settings().then((x) => { if (live) setS({ enabled: x.enabled, look: x.look ?? DEFAULT_LOOK }); }).catch(() => {});
    void load();
    const off = vb.subscribe(() => void load());
    return () => { live = false; off(); };
  }, [vb]);
  // no contact until the server says V can answer: a V that only shows errors is worse than none
  return vb && up ? s ?? { enabled: false, look: DEFAULT_LOOK } : null;
}

export function VApp({ onClose }: { onClose: () => void }) {
  const vb = backend.v as VBackend;
  const all = useT();
  const t = all.v;
  const s = useStore();
  const me = s.session?.userId ?? '';
  const partner = s.partner;
  const names = useMemo(() => Object.fromEntries((s.world?.profiles ?? []).filter((p) => p.crew_id === s.world?.crew.id).map((p) => [p.id, p.name])), [s.world]);
  const [settings, setSettings] = useState<VSettings | null>(null);
  const [crew, setCrew] = useState<VCrew | null>(null);
  const [shared, setShared] = useState<VShared>({ agreed: [], on: false });
  const [threads, setThreads] = useState<VThread[]>([]);
  const [firstLines, setFirstLines] = useState<Record<string, string>>({});
  const [reminders, setReminders] = useState<VReminder[]>([]);
  const [view, setView] = useState<View | null>(null);
  const [menu, setMenu] = useState(false);

  const reload = useCallback(async () => {
    const [st, cr, sh, th, rm] = await Promise.all([vb.settings(), vb.crew(), vb.shared(), vb.threads(), vb.reminders()]);
    setSettings(st); setCrew(cr); setShared(sh); setThreads(th); setReminders(rm);
    // a title for each personal talk: its first line, read here only, never stored
    const lines: Record<string, string> = {};
    await Promise.all(th.filter((x) => x.kind === 'personal').slice(0, 30).map(async (x) => {
      const m = (await vb.messages(x.id)).find((y) => y.role === 'user');
      if (m) lines[x.id] = m.body.slice(0, 80);
    }));
    setFirstLines(lines);
    return st;
  }, [vb]);

  useEffect(() => {
    void reload().then((st) => setView((v) => v ?? (st.enabled ? { k: 'list' } : { k: 'intro' })));
    return vb.subscribe(() => { void reload(); });
  }, [vb, reload]);

  const myLook = settings?.look ?? DEFAULT_LOOK;
  const crewLook = crew?.look ?? DEFAULT_LOOK;
  const personal = threads.filter((x) => x.kind === 'personal');
  const sharedThread = threads.find((x) => x.kind === 'shared') ?? null;
  const iAgreed = shared.agreed.includes(me);
  const theyAgreed = !!partner && shared.agreed.includes(partner.id);
  const run = async (f: () => Promise<unknown>) => { try { await f(); await reload(); } catch { s.toast(t.err.other, 'bad'); } };

  const openNew = async () => { const th = await vb.newThread('personal'); await reload(); setView({ k: 'thread', id: th.id }); };
  const openShared = async () => { const th = sharedThread ?? await vb.newThread('shared'); await reload(); setView({ k: 'thread', id: th.id }); };

  if (!settings || !view) return createPortal(<div className="chat v-app" role="dialog" aria-modal="true" aria-label={t.title} />, vRoot());

  const current = view.k === 'thread' ? threads.find((x) => x.id === view.id) ?? null : null;
  let body;
  if (view.k === 'intro') {
    body = (
      <div className="v-intro">
        <button className="icon-btn chat-back v-intro-close" aria-label={all.common.close} onClick={onClose}><Icon name="x" /></button>
        <img className="v-intro-bust" src={vAvatarUrl(DEFAULT_LOOK, 10)} alt="" />
        <h1 className="display v-intro-title">{t.introTitle}</h1>
        <p className="v-intro-lead">{t.introLead}</p>
        <dl className="v-facts">
          <div><dt><Icon name="eye" size={16} /> {t.seesTitle}</dt><dd>{t.sees}</dd></div>
          <div><dt><Icon name="shield" size={16} /> {t.goesTitle}</dt><dd>{vb.demo ? t.goesDemo : t.goes}</dd></div>
          <div><dt><Icon name="trash" size={16} /> {t.memoryTitle}</dt><dd>{t.memory}</dd></div>
          <div><dt><Icon name="users" size={16} /> {t.sharedTitle}</dt><dd>{t.shared}</dd></div>
        </dl>
        <div className="v-intro-foot">
          <button type="button" className="btn ghost" onClick={onClose}>{t.notNow}</button>
          <button type="button" className="btn primary" onClick={() => void run(() => vb.saveSettings({ enabled: true, consent: true })).then(() => setView({ k: 'look', shared: false, first: !settings.look }))}>{t.turnOn}</button>
        </div>
      </div>
    );
  } else if (view.k === 'look') {
    body = (
      <div className="v-scroll">
        <VLookEditor initial={view.shared ? crew?.look ?? null : settings.look} shared={view.shared} first={view.first}
          onCancel={() => setView({ k: 'list' })}
          onSave={async (look) => { await run(() => (view.shared ? vb.saveCrew({ look }) : vb.saveSettings({ look }))); setView({ k: 'list' }); }} />
      </div>
    );
  } else if (view.k === 'thread' && current) {
    body = (
      <VThreadView key={current.id} vb={vb} thread={current} me={me} names={names} look={current.kind === 'shared' ? crewLook : myLook}
        sharedOn={shared.on} onBack={() => { setView({ k: 'list' }); void reload(); }} onMenu={() => setMenu(true)} toast={(x) => s.toast(x)} />
    );
  } else if (view.k === 'settings') {
    body = (
      <>
        <header className="chat-head v-head">
          <button className="icon-btn chat-back" aria-label={all.chat.back} onClick={() => setView({ k: 'list' })}><Icon name="back" /></button>
          <div className="chat-who"><div className="chat-name">{t.settings}</div></div>
        </header>
        <div className="v-scroll v-settings">
          <Group>
            <Row icon="sparkles" title={t.setOn} detail={t.setOnLine}
              control={<Switch on={settings.enabled} label={t.setOn} onChange={(on) => void run(() => vb.saveSettings({ enabled: on })).then(() => { if (!on) onClose(); })} />} />
            <Row lead={<img className="v-ava" src={vFaceUrl(myLook)} alt="" width={30} height={30} />} title={t.changeLook} value={myLook.name} chevron onClick={() => setView({ k: 'look', shared: false, first: false })} />
          </Group>
          <Group label={t.setHistory}>
            <div className="row-item row-stack">
              <div className="seg" role="radiogroup" aria-label={t.setHistory}>
                {DAYS.map((d) => <button key={d} type="button" role="radio" aria-checked={settings.history_days === d} className={`seg-btn ${settings.history_days === d ? 'on' : ''}`} onClick={() => void run(() => vb.saveSettings({ history_days: d }))}>{t.days[d]}</button>)}
              </div>
            </div>
          </Group>
          {partner && (
            <Group label={t.together}>
              <Row icon="users" title={t.setShared} detail={t.setSharedLine}
                control={<Switch on={iAgreed} label={t.setShared} onChange={(on) => void run(() => vb.setSharedConsent(on))} />} />
              {shared.on && <>
                <Row lead={<img className="v-ava" src={vFaceUrl(crewLook)} alt="" width={30} height={30} />} title={t.lookShared} value={crewLook.name} chevron onClick={() => setView({ k: 'look', shared: true, first: false })} />
                <div className="row-item row-stack">
                  <div className="row-detail">{t.setSharedHistory}</div>
                  <div className="seg" role="radiogroup" aria-label={t.setSharedHistory}>
                    {DAYS.map((d) => <button key={d} type="button" role="radio" aria-checked={(crew?.history_days ?? 30) === d} className={`seg-btn ${(crew?.history_days ?? 30) === d ? 'on' : ''}`} onClick={() => void run(() => vb.saveCrew({ history_days: d }))}>{t.days[d]}</button>)}
                  </div>
                </div>
              </>}
            </Group>
          )}
          <Group label={t.setReminders}>
            {reminders.filter((r) => !r.cancelled_at && !r.sent_at).length === 0
              ? <div className="row-item"><span className="row-detail">{t.noReminders}</span></div>
              : reminders.filter((r) => !r.cancelled_at && !r.sent_at).map((r) => (
                <Row key={r.id} icon="bell" title={r.text} detail={fmtDate(r.due_at.slice(0, 10), { weekday: 'short', month: 'short', day: 'numeric' }) + ', ' + new Date(r.due_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                  control={<button type="button" className="btn ghost sm" onClick={() => void run(() => vb.cancelReminder(r.id))}>{t.cancelReminder}</button>} />
              ))}
          </Group>
          <Group label={t.setPrivacy} footer={vb.demo ? t.goesDemo : t.provider}>
            <div className="row-item row-stack"><b>{t.seesTitle}</b><span className="row-detail">{t.sees}</span></div>
            <div className="row-item row-stack"><b>{t.goesTitle}</b><span className="row-detail">{vb.demo ? t.goesDemo : t.goes}</span></div>
            <Row icon="trash" tone="bad" title={t.deleteAll} onClick={() => void confirmAsk({ title: t.deleteAllQ, body: t.deleteAllBody, ok: all.common.delete, tone: 'bad' })
              .then((ok) => { if (ok) void run(() => vb.deleteAll()).then(() => { s.toast(t.deleted); onClose(); }); })} />
          </Group>
        </div>
      </>
    );
  } else {
    body = (
      <>
        <header className="chat-head v-head">
          <button className="icon-btn chat-back" aria-label={all.chat.back} onClick={onClose}><Icon name="back" /></button>
          <img className="v-ava" src={vFaceUrl(myLook)} alt="" width={38} height={38} />
          <div className="chat-who"><div className="chat-name">{myLook.name}</div><div className="chat-status hud">{t.contactLine}</div></div>
          <button className="icon-btn" aria-label={t.settings} onClick={() => setView({ k: 'settings' })}><Icon name="settings" /></button>
        </header>
        <div className="v-scroll v-home">
          {vb.demo && <div className="chat-sys v-demo-note">{t.demoBanner}</div>}
          {partner && (
            <Group>
              <Row className="v-couple" lead={<Avatar p={partner} size={30} />} title={fill(t.coupleChat, { name: partner.name })}
                detail={<><Icon name="lock" size={12} /> {t.coupleChatLock}</>} chevron onClick={() => { onClose(); s.openChat(true); }} />
            </Group>
          )}
          <Group label={t.justYou} footer={personal.length > 0 && <button type="button" className="btn ghost block v-new" onClick={() => void openNew()}><Icon name="plus" size={18} /> {t.newChat}</button>}>
            {personal.length === 0
              ? <Row icon="chat" title={t.newChat} detail={fill(t.emptyLine, { name: myLook.name })} chevron onClick={() => void openNew()} />
              : personal.map((x) => (
                <Row key={x.id} lead={<img className="v-ava" src={vFaceUrl(myLook)} alt="" width={30} height={30} />} title={firstLines[x.id] ?? t.untitled}
                  detail={fmtDate(x.last_at.slice(0, 10), { month: 'short', day: 'numeric' })} chevron onClick={() => setView({ k: 'thread', id: x.id })} />
              ))}
          </Group>
          {partner && (
            <Group label={t.together}>
              {shared.on ? (
                <Row lead={<img className="v-ava" src={vFaceUrl(crewLook)} alt="" width={30} height={30} />} title={fill(t.sharedOn, { name: partner.name })}
                  detail={t.sharedBanner} chevron onClick={() => void openShared()} />
              ) : (
                <Row icon="users" title={theyAgreed ? fill(t.sharedTheyAsked, { name: partner.name }) : iAgreed ? fill(t.sharedWaiting, { name: partner.name }) : t.sharedAsk}
                  detail={t.sharedAskLine}
                  control={iAgreed
                    ? <button type="button" className="btn ghost sm" onClick={() => void run(() => vb.setSharedConsent(false))}>{t.withdraw}</button>
                    : <button type="button" className="btn primary sm" onClick={() => void run(() => vb.setSharedConsent(true))}>{t.agree}</button>} />
              )}
            </Group>
          )}
        </div>
      </>
    );
  }

  return createPortal(
    <div className="chat v-app" role="dialog" aria-modal="true" aria-label={t.title} data-view={view.k}>
      {body}
      {menu && current && (
        <Sheet onClose={() => setMenu(false)}>
          <div className="sheet-body">
            <Group>
              {current.kind === 'personal' && <Row icon="plus" title={t.newChat} onClick={() => { setMenu(false); void openNew(); }} />}
              <Row icon="palette" title={current.kind === 'shared' ? t.lookShared : t.changeLook} chevron onClick={() => { setMenu(false); setView({ k: 'look', shared: current.kind === 'shared', first: false }); }} />
              <Row icon="settings" title={t.settings} chevron onClick={() => { setMenu(false); setView({ k: 'settings' }); }} />
              <Row icon="trash" tone="bad" title={t.deleteHistory} onClick={() => {
                setMenu(false);
                void confirmAsk({ title: t.deleteHistoryQ, body: current.kind === 'shared' ? t.deleteSharedBody : t.deleteHistoryBody, ok: all.common.delete, tone: 'bad' })
                  .then((ok) => { if (ok) void run(() => vb.deleteThread(current.id)).then(() => setView({ k: 'list' })); });
              }} />
            </Group>
          </div>
        </Sheet>
      )}
    </div>,
    vRoot(),
  );
}
