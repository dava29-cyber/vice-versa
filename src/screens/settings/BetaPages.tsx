/** Settings pages for the closed beta: the couple's rule for leaving, leaving the couple, feedback. */
import { useState } from 'react';
import { useStore } from '../../store';
import { backend } from '../../backend';
import { confirmAsk } from '../../components/Confirm';
import { RulePicker } from '../Onboarding';
import type { BreakupRule } from '../../game/types';
import { fill, useT } from '../../i18n';

/** What happens to what we share if one of us leaves: alone I set it, two of us agree on it. */
export function RuleBody() {
  const t = useT();
  const s = useStore();
  const crew = s.world!.crew;
  const rule: BreakupRule = crew.after_breakup ?? 'stays';
  const proposal = crew.after_breakup_proposal ?? null;
  const name = s.partner?.name ?? t.common.partner;
  const set = (r: BreakupRule) => s.run(() => backend.setAfterBreakup(r), t.calendar.saved);
  return (
    <div className="page-body rule-page">
      <p className="dim settings-lead">{t.beta.ruleLater}</p>
      {proposal && crew.after_breakup_by && crew.after_breakup_by !== s.me?.id && (
        <div className="card rule-proposal col" role="status">
          <div>{fill(t.beta.ruleProposedByPartner, { name, rule: t.beta.rules[proposal] })}</div>
          <div className="sheet-actions" style={{ marginTop: 0 }}>
            <button className="btn ghost" onClick={() => void set(rule)}>{t.beta.keepAsIs}</button>
            <button className="btn primary grow rule-agree" onClick={() => void set(proposal)}>{t.beta.agree}</button>
          </div>
        </div>
      )}
      {proposal && crew.after_breakup_by === s.me?.id && (
        <div className="card rule-proposal col" role="status">
          <div>{fill(t.beta.ruleProposedByMe, { name, rule: t.beta.rules[proposal] })}</div>
          <button className="btn ghost" onClick={() => void set(rule)}>{t.beta.keepAsIs}</button>
        </div>
      )}
      <RulePicker value={rule} label={t.beta.ruleTitle} onPick={(r) => { if (r !== rule) void set(r); }} />
    </div>
  );
}

/** Leave the couple and keep the account: what stays follows the rule; the city takes no one new. */
export function LeaveCoupleBody({ onDownload }: { onDownload: () => void }) {
  const t = useT();
  const s = useStore();
  const partner = s.partner;
  const name = partner?.name ?? t.common.partner;
  const rule = s.world?.crew.after_breakup ?? 'stays';
  const what = !partner ? t.beta.leaveAlone : fill(rule === 'stays' ? t.beta.leaveStays : t.beta.leaveLeaves, { name });
  const demo = backend.mode === 'demo';
  async function go() {
    if (!(await confirmAsk({ title: t.beta.leaveTitle, body: partner ? `${what} ${fill(t.beta.leaveFinal, { name })}` : what, ok: t.beta.leaveOk, tone: 'bad' }))) return;
    await s.run(() => backend.leaveCrew());
  }
  return (
    <div className="page-body leave-couple">
      <p className="settings-lead">{what}</p>
      {partner && <p className="dim settings-lead">{fill(t.beta.leaveFinal, { name })}</p>}
      <div className="sheet-actions" style={{ marginTop: 0 }}>
        <button className="btn ghost" onClick={onDownload}>{t.settings.export}</button>
        <button className="btn bad grow leave-couple-ok" disabled={demo} onClick={() => void go()}>{t.beta.leaveOk}</button>
      </div>
    </div>
  );
}

/** A few words to the people who make the app: only the words and the app version are sent. */
export function FeedbackBody({ onSent }: { onSent: () => void }) {
  const t = useT();
  const s = useStore();
  const [text, setText] = useState('');
  async function send() {
    const ok = await s.run(async () => { await backend.sendFeedback(text.trim()); return true; }, t.beta.feedbackThanks);
    if (ok) { setText(''); onSent(); }
  }
  return (
    <div className="page-body feedback-page col">
      <label className="sr-only" htmlFor="feedback-text">{t.beta.feedbackRow}</label>
      <textarea id="feedback-text" className="input feedback-text" rows={6} maxLength={2000} placeholder={t.beta.feedbackPh} value={text} onChange={(e) => setText(e.target.value)} />
      <button className="btn primary block feedback-send" disabled={!text.trim()} onClick={() => void send()}>{t.beta.feedbackSend}</button>
    </div>
  );
}
