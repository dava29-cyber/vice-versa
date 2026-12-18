/** A new couple's first minutes: send the invite as a link, three first steps, and what is left when a partner goes. */
import { useState } from 'react';
import { useStore } from '../../store';
import { Icon } from '../../components/Icon';
import { confirmAsk } from '../../components/Confirm';
import { backend } from '../../backend';
import { fill, useT } from '../../i18n';
import { inviteLink, startSteps } from '../../lib/invite';

/** The couple code, sent as a link through the phone's share sheet (copied where there is none). */
export function InviteBlock() {
  const t = useT();
  const s = useStore();
  const code = s.world?.crew.invite_code ?? '';
  const link = inviteLink(location.origin, code);
  async function share() {
    const text = fill(t.beta.shareText, { name: s.me?.name ?? '' });
    try {
      if (navigator.share) { await navigator.share({ title: 'VICE VERSA', text, url: link }); return; }
    } catch (e) {
      if ((e as { name?: string })?.name === 'AbortError') return; // closed the share sheet
    }
    await navigator.clipboard?.writeText(`${text} ${link}`).catch(() => {});
    s.toast(t.beta.linkCopied);
  }
  return (
    <div className="invite me-invite">
      <div className="hud dim">{t.phone.inviteHint}</div>
      <div className="invite-actions">
        <button className="display invite-code" onClick={() => { void navigator.clipboard?.writeText(code); s.toast(t.phone.codeCopied); }}>{code} <Icon name="copy" size={18} /></button>
        <button className="btn primary sm invite-share" onClick={() => void share()}><Icon name="send" size={16} /> {t.beta.shareInvite}</button>
      </div>
    </div>
  );
}

/** My partner left: this city takes no one new; a new start is a new city. */
export function LeftCity() {
  const t = useT();
  const s = useStore();
  async function fresh() {
    if (!(await confirmAsk({ title: t.beta.newCityTitle, body: t.beta.newCityBody, ok: t.beta.newCity, tone: 'bad' }))) return;
    await s.run(() => backend.leaveCrew());
    await s.refresh();
  }
  return (
    <div className="card left-city col" role="status">
      <div className="display" style={{ fontSize: 20 }}>{s.world?.crew.legacy_invite_locked ? t.beta.lockedTitle : t.beta.leftTitle}</div>
      <p className="dim" style={{ margin: 0 }}>{t.beta.leftBody}</p>
      <div className="sheet-actions" style={{ marginTop: 0 }}>
        <button className="btn ghost" onClick={() => s.openSettings(true)}>{t.settings.export}</button>
        <button className="btn primary grow" onClick={() => void fresh()}>{t.beta.newCity}</button>
      </div>
    </div>
  );
}

const hideKey = (crew: string) => `vv-start-hidden-${crew}`;

/** Three first steps, ticked from what you have already made; gone once done or hidden. */
export function StartCard({ onInvite, onPlan }: { onInvite: () => void; onPlan: () => void }) {
  const t = useT();
  const s = useStore();
  const w = s.world;
  const [hidden, setHidden] = useState(() => { try { return !!w && localStorage.getItem(hideKey(w.crew.id)) === '1'; } catch { return false; } });
  if (!w || hidden) return null;
  const steps = startSteps({ partner: !!s.partner, missions: w.missions.length, events: (w.events ?? []).length });
  if (steps.done) return null;
  const items: { key: 'invite' | 'mission' | 'plan'; label: string; go: () => void }[] = [
    { key: 'invite', label: t.beta.startInvite, go: onInvite },
    { key: 'mission', label: t.beta.startMission, go: () => s.openComposer() },
    { key: 'plan', label: t.beta.startPlan, go: onPlan },
  ];
  return (
    <section className="card start-card" aria-label={t.beta.startTitle}>
      <div className="start-head">
        <div className="display" style={{ fontSize: 20 }}>{t.beta.startTitle}</div>
        <button className="btn ghost sm" onClick={() => { try { localStorage.setItem(hideKey(w.crew.id), '1'); } catch { /* private mode */ } setHidden(true); }}>{t.beta.startHide}</button>
      </div>
      <ol className="start-steps">
        {items.map((it) => (
          <li key={it.key} data-step={it.key} className={steps[it.key] ? 'done' : ''}>
            <button className="start-step" disabled={steps[it.key]} onClick={it.go}>
              <span className={`start-tick ${steps[it.key] ? 'on' : ''}`} aria-hidden="true">{steps[it.key] ? <Icon name="check" size={14} /> : null}</span>
              <span className="grow">{it.label}</span>
              {!steps[it.key] && <Icon name="chevron" size={16} />}
            </button>
          </li>
        ))}
      </ol>
    </section>
  );
}
