import { useState } from 'react';
import { backend } from '../backend';
import { useStore } from '../store';
import { Icon } from '../components/Icon';
import { sfx } from '../lib/sound';
import { isIos, isStandalone } from '../lib/push';
import { CoverHeart } from '../art/PixelHeart';
import { friendlyError } from '../lib/errors';

export function Logo({ size = 64 }: { size?: number }) {
  return (
    <div className="logo" style={{ fontSize: size }}>
      <span className="display logo-vice">Vice</span>
      <span className="display logo-versa">Versa</span>
    </div>
  );
}

const TIPS = [
  'Tip: secret missions stay hidden until your partner reaches the marker.',
  'Tip: stock your Reward Shop. Mission cash is only fun if there is something to spend it on.',
  'Tip: co-op heists pay out to both of you.',
  'Tip: wanted stars climb as a deadline gets closer.',
  'Tip: tap the dice in the Mission Planner when you need an idea.',
];

export function Boot() {
  const tip = TIPS[Math.floor(Date.now() / 10000) % TIPS.length];
  return (
    <div className="boot">
      <div className="boot-sun" />
      <div className="boot-city" />
      <CoverHeart size={126} className="boot-heart" />
      <Logo size={78} />
      <div className="boot-bottom">
        <div className="loading-bar"><span /></div>
        <div className="hud dim" style={{ fontSize: 13 }}>{tip}</div>
      </div>
    </div>
  );
}

/** Signed in, but the first load could not reach the server. Never shown as a sign-in form. */
export function OfflineBoot({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="boot">
      <div className="boot-sun" />
      <div className="boot-city" />
      <CoverHeart size={126} className="boot-heart" />
      <Logo size={64} />
      <div className="boot-bottom">
        <div className="hud center" style={{ fontSize: 15 }}>No connection</div>
        <div className="dim center" style={{ fontSize: 14 }}>VICE VERSA syncs with your partner over the internet. It will reconnect by itself.</div>
        <button className="btn primary block" onClick={onRetry}>Try again</button>
      </div>
    </div>
  );
}

export function Auth() {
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
        if (r.needsConfirm) { setMsg('Check your email to confirm, then sign in.'); setMode('in'); return; }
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
      <CoverHeart size={132} className="onboard-heart" />
      <Logo size={64} />
      <p className="hud dim center" style={{ letterSpacing: '0.2em', marginTop: 10 }}>Two players. One city. Real life.</p>
      {isIos() && !isStandalone() && (
        <div className="card install-hint">
          <Icon name="phone" /> <span>For the full-screen app and notifications: tap <b>Share</b> then <b>Add to Home Screen</b>, and open it from there.</span>
        </div>
      )}
      <div className="panel onboard-card">
        <div className="seg" style={{ marginBottom: 14 }}>
          <button className={`seg-btn hud ${mode === 'up' ? 'on' : ''}`} onClick={() => setMode('up')}>New player</button>
          <button className={`seg-btn hud ${mode === 'in' ? 'on' : ''}`} onClick={() => setMode('in')}>Sign in</button>
        </div>
        <div className="col">
          {mode === 'up' && <div className="field"><label>Player name</label><input className="input" autoComplete="nickname" value={name} onChange={(e) => setName(e.target.value)} placeholder="What should they call you?" /></div>}
          <div className="field"><label>Email</label><input className="input" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
          <div className="field"><label>Password</label><input className="input" type="password" autoComplete={mode === 'up' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && submit()} />
            {mode === 'up' && <div className="field-hint">At least 6 characters.</div>}</div>
          {msg && <div className="err">{msg}</div>}
          <button className="btn primary block" disabled={busy || !email || password.length < 6 || (mode === 'up' && !name.trim())} onClick={submit}>
            {busy ? 'Loading…' : mode === 'up' ? 'Create player' : 'Enter the city'}
          </button>
        </div>
      </div>
    </div>
  );
}

export function CrewSetup() {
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
      if (mode === 'create') await backend.createCrew(name.trim() || 'Our City', date || null);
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
        <div className="display" style={{ fontSize: 30, marginBottom: 4 }}>Form your crew</div>
        <p className="dim" style={{ marginTop: 0 }}>One of you starts the crew. The other joins with the invite code.</p>
        <div className="seg" style={{ marginBottom: 14 }}>
          <button className={`seg-btn hud ${mode === 'create' ? 'on' : ''}`} onClick={() => setMode('create')}>Start a crew</button>
          <button className={`seg-btn hud ${mode === 'join' ? 'on' : ''}`} onClick={() => setMode('join')}>Join with code</button>
        </div>
        <div className="col">
          {mode === 'create' ? (
            <>
              <div className="field"><label>Name your city</label><input className="input" placeholder="e.g. Empire City" value={name} onChange={(e) => setName(e.target.value)} /></div>
              <div className="field"><label>Together since (optional)</label><input className="input" type="date" value={date} onChange={(e) => setDate(e.target.value)} /></div>
            </>
          ) : (
            <div className="field"><label>Invite code</label><input className="input display-input" style={{ textTransform: 'uppercase', letterSpacing: '0.3em' }} maxLength={8} value={code} onChange={(e) => setCode(e.target.value.replace(/\s/g, ''))} placeholder="ABCD2345" autoCapitalize="characters" autoCorrect="off" spellCheck={false} /></div>
          )}
          {msg && <div className="err">{msg}</div>}
          <button className="btn primary block" disabled={busy || (mode === 'join' && code.trim().length < 6)} onClick={go}>{busy ? 'Loading…' : mode === 'create' ? 'Start crew' : 'Join crew'}</button>
        </div>
      </div>
      <button className="btn ghost sm" style={{ marginTop: 20 }} onClick={() => backend.signOut()}>Sign out</button>
    </div>
  );
}
