import { useEffect, useRef, useState } from 'react';
import { backend } from '../backend';
import { useStore } from '../store';
import { Icon } from '../components/Icon';
import { sfx } from '../lib/sound';
import { isIos, isStandalone } from '../lib/push';
import { CoverHeart } from '../art/PixelHeart';
import { friendlyError } from '../lib/errors';
import { LanguagePicker } from '../components/LanguagePicker';
import { markPendingLang, setLang, tr, useT } from '../i18n';
import { forgetInvite, isCoupleCode, isInviteCode, pendingInvite, recoveryError, rememberInvite } from '../lib/invite';
import type { BreakupRule } from '../game/types';

export function Logo({ size = 64 }: { size?: number }) {
  return (
    <div className="logo" style={{ fontSize: size }}>
      <span className="display logo-vice">Vice</span>
      <span className="display logo-versa">Versa</span>
    </div>
  );
}


export function Boot() {
  const tips = tr().onboarding.tips;
  const tip = tips[Math.floor(Date.now() / 10000) % tips.length];
  return (
    <div className="boot">
      <div className="boot-sun" />
      <div className="boot-city" />
      <CoverHeart size={156} className="boot-heart" />
      <Logo size={78} />
      <div className="boot-bottom">
        <div className="loading-bar"><span /></div>
        <div className="hud dim" style={{ fontSize: 14 }}>{tip}</div>
      </div>
    </div>
  );
}

/** Signed in, but the first load could not reach the server. Never shown as a sign-in form. */
export function OfflineBoot({ onRetry }: { onRetry: () => void }) {
  const t = useT();
  return (
    <div className="boot">
      <div className="boot-sun" />
      <div className="boot-city" />
      <CoverHeart size={156} className="boot-heart" />
      <Logo size={64} />
      <div className="boot-bottom">
        <div className="hud center" style={{ fontSize: 16 }}>{t.onboarding.offline}</div>
        <div className="dim center" style={{ fontSize: 14 }}>{t.onboarding.offlineHint}</div>
        <button className="btn primary block" onClick={onRetry}>{t.onboarding.tryAgain}</button>
      </div>
    </div>
  );
}

export function Auth() {
  const t = useT();
  const [expired] = useState(() => recoveryError(location.search, location.hash));
  const [mode, setMode] = useState<'in' | 'up' | 'forgot'>(expired ? 'forgot' : 'up');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [invite, setInvite] = useState(pendingInvite);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(expired ? t.beta.resetExpired : '');
  const [note, setNote] = useState('');
  const { refresh } = useStore();

  const submit = async () => {
    sfx.unlock();
    setBusy(true); setMsg(''); setNote('');
    try {
      if (mode === 'forgot') {
        await backend.resetPassword(email.trim());
        setNote(tr().beta.linkSent);
        return;
      }
      if (mode === 'up') {
        rememberInvite(invite);
        const r = await backend.signUp(email.trim(), password, name.trim(), invite);
        if (r.needsConfirm) { setNote(tr().onboarding.confirmEmail); setMode('in'); return; }
      } else {
        await backend.signIn(email.trim(), password);
      }
      await refresh();
    } catch (e) {
      setMsg(friendlyError(e));
    } finally { setBusy(false); }
  };
  const go = (m: typeof mode) => { setMode(m); setMsg(''); setNote(''); };
  const ready = !!email.trim() && (mode === 'forgot' || password.length >= 6) && (mode !== 'up' || (!!name.trim() && isInviteCode(invite)));

  return (
    <div className="onboard">
      <div className="boot-sun small" />
      <CoverHeart size={164} className="onboard-heart" />
      <Logo size={64} />
      <p className="hud dim center" style={{ letterSpacing: '0.2em', marginTop: 10 }}>{t.onboarding.tagline}</p>
      <LanguagePicker onPick={(code) => { markPendingLang(); void setLang(code); }} />
      {isIos() && !isStandalone() && (
        <div className="card install-hint">
          <Icon name="phone" /> <span>{t.onboarding.installA}<b>{t.onboarding.share}</b>{t.onboarding.installB}<b>{t.onboarding.addHome}</b>{t.onboarding.installC}</span>
        </div>
      )}
      <div className="panel onboard-card">
        {mode === 'forgot' ? (
          <div className="col forgot-form">
            <div className="display" style={{ fontSize: 24 }}>{t.beta.forgotTitle}</div>
            <p className="dim" style={{ margin: 0 }}>{t.beta.forgotHint}</p>
            <div className="field"><label htmlFor="forgot-email">{t.onboarding.email}</label><input id="forgot-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ready && submit()} /></div>
            {msg && <div className="err">{msg}</div>}
            {note && <div className="ok-note" role="status">{note}</div>}
            <button className="btn primary block" disabled={busy || !ready} onClick={submit}>{busy ? t.onboarding.loading : t.beta.sendLink}</button>
            <button className="btn ghost sm" onClick={() => go('in')}>{t.beta.backToSignIn}</button>
          </div>
        ) : (<>
          <div className="seg" style={{ marginBottom: 14 }}>
            <button className={`seg-btn hud ${mode === 'up' ? 'on' : ''}`} onClick={() => go('up')}>{t.onboarding.newPlayer}</button>
            <button className={`seg-btn hud ${mode === 'in' ? 'on' : ''}`} onClick={() => go('in')}>{t.onboarding.signIn}</button>
          </div>
          <div className="col">
            {mode === 'up' && (
              <div className="field"><label htmlFor="su-invite">{t.beta.invite}</label>
                <input id="su-invite" className="input display-input invite-input" style={{ textTransform: 'uppercase', letterSpacing: '0.2em' }} maxLength={16} value={invite}
                  onChange={(e) => setInvite(e.target.value.replace(/\s/g, ''))} placeholder={t.beta.invitePh} autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
                <div className="field-hint">{t.beta.inviteHint}</div></div>
            )}
            {mode === 'up' && <div className="field"><label htmlFor="su-name">{t.onboarding.playerName}</label><input id="su-name" className="input" autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} placeholder={t.onboarding.playerNamePh} /></div>}
            <div className="field"><label htmlFor="su-email">{t.onboarding.email}</label><input id="su-email" className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
            <div className="field"><label htmlFor="su-pass">{t.onboarding.password}</label><input id="su-pass" className="input" type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && ready && submit()} />
              {mode === 'up' && <div className="field-hint">{t.onboarding.passwordHint}</div>}</div>
            {msg && <div className="err">{msg}</div>}
            {note && <div className="ok-note" role="status">{note}</div>}
            <button className="btn primary block" disabled={busy || !ready} onClick={submit}>
              {busy ? t.onboarding.loading : mode === 'up' ? t.onboarding.createPlayer : t.onboarding.enterCity}
            </button>
            {mode === 'in' && <button className="btn ghost sm forgot-link" onClick={() => go('forgot')}>{t.beta.forgot}</button>}
          </div>
        </>)}
      </div>
    </div>
  );
}

/** Opened from the password email: the link signed me in, now a new password. */
export function NewPassword({ onDone }: { onDone: () => void }) {
  const t = useT();
  const s = useStore();
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const save = async () => {
    setBusy(true); setMsg('');
    try {
      await backend.updatePassword(password);
      s.toast(t.beta.passSaved);
      onDone();
    } catch (e) { setMsg(friendlyError(e)); } finally { setBusy(false); }
  };
  return (
    <div className="onboard new-password" role="dialog" aria-label={t.beta.newPassTitle}>
      <div className="boot-sun small" />
      <Logo size={52} />
      <div className="panel onboard-card col" style={{ marginTop: 26 }}>
        <div className="display" style={{ fontSize: 26 }}>{t.beta.newPassTitle}</div>
        <div className="field"><label htmlFor="np-pass">{t.beta.newPass}</label><input id="np-pass" className="input" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && password.length >= 6 && save()} />
          <div className="field-hint">{t.onboarding.passwordHint}</div></div>
        {msg && <div className="err">{msg}</div>}
        <button className="btn primary block" disabled={busy || password.length < 6} onClick={save}>{busy ? t.onboarding.loading : t.beta.savePass}</button>
      </div>
    </div>
  );
}

/** The couple's rule for leaving, as two cards to pick from. */
export function RulePicker({ value, onPick, label }: { value: BreakupRule; onPick: (r: BreakupRule) => void; label: string }) {
  const t = useT();
  return (
    <div className="col rule-picker" role="radiogroup" aria-label={label} style={{ gap: 8 }}>
      {(['stays', 'leaves'] as const).map((r) => (
        <button key={r} type="button" role="radio" aria-checked={value === r} className={`level-card card ${value === r ? 'on' : ''}`} data-rule={r} onClick={() => onPick(r)}>
          <Icon name={r === 'stays' ? 'heart' : 'users'} />
          <span className="grow">
            <span className="level-name">{t.beta.rules[r]}</span>
            <span className="dim level-hint">{t.beta.ruleHints[r]}</span>
          </span>
          <span className={`radio ${value === r ? 'on' : ''}`} aria-hidden="true" />
        </button>
      ))}
    </div>
  );
}

export function CrewSetup() {
  const t = useT();
  const { refresh } = useStore();
  const invite = useRef(pendingInvite());
  const couple = isCoupleCode(invite.current);
  const [mode, setMode] = useState<'create' | 'join'>(couple ? 'join' : 'create');
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [rule, setRule] = useState<BreakupRule>('stays');
  const [code, setCode] = useState(couple ? invite.current : '');
  const [beta, setBeta] = useState(couple ? '' : invite.current);
  const [needBeta, setNeedBeta] = useState(false);
  const [busy, setBusy] = useState(couple);
  const [msg, setMsg] = useState('');
  const joining = useRef(false);
  const done = async () => { forgetInvite(); sfx.levelUp(); await refresh(); };
  // came with a partner's link: join at once, nothing to choose
  useEffect(() => {
    if (!couple || joining.current) return;
    joining.current = true;
    void backend.joinCrew(invite.current).then(done, (e) => { setMsg(friendlyError(e)); setBusy(false); });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const go = async () => {
    setBusy(true); setMsg('');
    try {
      if (mode === 'create') await backend.createCrew(name.trim() || tr().onboarding.defaultCity, date || null, rule, needBeta ? beta : undefined);
      else await backend.joinCrew(code.trim());
      await done();
    } catch (e) {
      if (mode === 'create' && /invite_required/i.test(String((e as { message?: string })?.message ?? ''))) setNeedBeta(true);
      setMsg(friendlyError(e));
    } finally { setBusy(false); }
  };
  return (
    <div className="onboard">
      <div className="boot-sun small" />
      <Logo size={52} />
      <div className="panel onboard-card" style={{ marginTop: 26 }}>
        <div className="display" style={{ fontSize: 28, marginBottom: 4 }}>{t.onboarding.formCrew}</div>
        <p className="dim" style={{ marginTop: 0 }}>{couple && busy ? t.beta.joining : t.onboarding.formCrewHint}</p>
        <div className="seg" style={{ marginBottom: 14 }}>
          <button className={`seg-btn hud ${mode === 'create' ? 'on' : ''}`} onClick={() => setMode('create')}>{t.onboarding.startACrew}</button>
          <button className={`seg-btn hud ${mode === 'join' ? 'on' : ''}`} onClick={() => setMode('join')}>{t.onboarding.joinWithCode}</button>
        </div>
        <div className="col">
          {mode === 'create' ? (
            <>
              <div className="field"><label htmlFor="cs-name">{t.onboarding.nameCity}</label><input id="cs-name" className="input" placeholder={t.onboarding.nameCityPh} value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div className="field"><label htmlFor="cs-date">{t.onboarding.since}</label><input id="cs-date" className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
              <div className="field"><label>{t.beta.ruleTitle}</label>
                <RulePicker value={rule} onPick={setRule} label={t.beta.ruleTitle} />
                <div className="field-hint">{t.beta.ruleLater}</div></div>
              {needBeta && (
                <div className="field"><label htmlFor="cs-beta">{t.beta.betaCode}</label>
                  <input id="cs-beta" className="input display-input" style={{ textTransform: 'uppercase', letterSpacing: '0.2em' }} maxLength={16} value={beta}
                    onChange={(e) => setBeta(e.target.value.replace(/\s/g, ''))} autoCapitalize="characters" autoCorrect="off" spellCheck={false} />
                  <div className="field-hint">{t.beta.betaCodeHint}</div></div>
              )}
            </>
          ) : (
            <div className="field"><label htmlFor="cs-code">{t.onboarding.inviteCode}</label><input id="cs-code" className="input display-input" style={{ textTransform: 'uppercase', letterSpacing: '0.3em' }} maxLength={8} value={code} onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))} placeholder="ABCD2345" autoCapitalize="characters" autoCorrect="off" spellCheck={false} /></div>
          )}
          {msg && <div className="err">{msg}</div>}
          <button className="btn primary block" disabled={busy || (mode === 'join' && code.trim().length < 6) || (needBeta && mode === 'create' && beta.trim().length < 6)} onClick={go}>{busy ? t.onboarding.loading : mode === 'create' ? t.onboarding.startCrew : t.onboarding.joinCrew}</button>
        </div>
      </div>
      <button className="btn ghost sm" style={{ marginTop: 20 }} onClick={() => backend.signOut()}>{t.onboarding.signOut}</button>
    </div>
  );
}
