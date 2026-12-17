import { useState } from 'react';
import { backend } from '../backend';
import { useStore } from '../store';
import { Icon } from '../components/Icon';
import { sfx } from '../lib/sound';
import { isIos, isStandalone } from '../lib/push';
import { CoverHeart } from '../art/PixelHeart';
import { friendlyError } from '../lib/errors';
import { LanguagePicker } from '../components/LanguagePicker';
import { markPendingLang, setLang, tr, useT } from '../i18n';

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
  const [mode, setMode] = useState<'in' | 'up'>('up');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [name, setName] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const { refresh } = useStore();

  const submit = async () => {
    sfx.unlock();
    setBusy(true); setMsg('');
    try {
      if (mode === 'up') {
        const r = await backend.signUp(email.trim(), password, name.trim());
        if (r.needsConfirm) { setMsg(tr().onboarding.confirmEmail); setMode('in'); return; }
      } else {
        await backend.signIn(email.trim(), password);
      }
      await refresh();
    } catch (e) {
      setMsg(friendlyError(e));
    } finally { setBusy(false); }
  };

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
        <div className="seg" style={{ marginBottom: 14 }}>
          <button className={`seg-btn hud ${mode === 'up' ? 'on' : ''}`} onClick={() => setMode('up')}>{t.onboarding.newPlayer}</button>
          <button className={`seg-btn hud ${mode === 'in' ? 'on' : ''}`} onClick={() => setMode('in')}>{t.onboarding.signIn}</button>
        </div>
        <div className="col">
          {mode === 'up' && <div className="field"><label>{t.onboarding.playerName}</label><input className="input" autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} placeholder={t.onboarding.playerNamePh} /></div>}
          <div className="field"><label>{t.onboarding.email}</label><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="field"><label>{t.onboarding.password}</label><input className="input" type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
            {mode === 'up' && <div className="field-hint">{t.onboarding.passwordHint}</div>}</div>
          {msg && <div className="err">{msg}</div>}
          <button className="btn primary block" disabled={busy || !email || password.length < 6 || (mode === 'up' && !name.trim())} onClick={submit}>
            {busy ? t.onboarding.loading : mode === 'up' ? t.onboarding.createPlayer : t.onboarding.enterCity}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CrewSetup() {
  const t = useT();
  const { refresh } = useStore();
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [name, setName] = useState('');
  const [date, setDate] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');
  const go = async () => {
    setBusy(true); setMsg('');
    try {
      if (mode === 'create') await backend.createCrew(name.trim() || tr().onboarding.defaultCity, date || null);
      else await backend.joinCrew(code.trim());
      sfx.levelUp();
      await refresh();
    } catch (e) { setMsg(friendlyError(e)); } finally { setBusy(false); }
  };
  return (
    <div className="onboard">
      <div className="boot-sun small" />
      <Logo size={52} />
      <div className="panel onboard-card" style={{ marginTop: 26 }}>
        <div className="display" style={{ fontSize: 28, marginBottom: 4 }}>{t.onboarding.formCrew}</div>
        <p className="dim" style={{ marginTop: 0 }}>{t.onboarding.formCrewHint}</p>
        <div className="seg" style={{ marginBottom: 14 }}>
          <button className={`seg-btn hud ${mode === 'create' ? 'on' : ''}`} onClick={() => setMode('create')}>{t.onboarding.startACrew}</button>
          <button className={`seg-btn hud ${mode === 'join' ? 'on' : ''}`} onClick={() => setMode('join')}>{t.onboarding.joinWithCode}</button>
        </div>
        <div className="col">
          {mode === 'create' ? (
            <>
              <div className="field"><label>{t.onboarding.nameCity}</label><input className="input" placeholder={t.onboarding.nameCityPh} value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div className="field"><label>{t.onboarding.since}</label><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            </>
          ) : (
            <div className="field"><label>{t.onboarding.inviteCode}</label><input className="input display-input" style={{ textTransform: 'uppercase', letterSpacing: '0.3em' }} maxLength={8} value={code} onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))} placeholder="ABCD2345" autoCapitalize="characters" autoCorrect="off" spellCheck={false} /></div>
          )}
          {msg && <div className="err">{msg}</div>}
          <button className="btn primary block" disabled={busy || (mode === 'join' && code.trim().length < 6)} onClick={go}>{busy ? t.onboarding.loading : mode === 'create' ? t.onboarding.startCrew : t.onboarding.joinCrew}</button>
        </div>
      </div>
      <button className="btn ghost sm" style={{ marginTop: 20 }} onClick={() => backend.signOut()}>{t.onboarding.signOut}</button>
    </div>
  );
}
