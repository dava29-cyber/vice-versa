import { useEffect, useState } from 'react';
import { useStore, type Overlay } from '../store';
import { CAT } from '../game/categories';
import { rankTitle, formatCash } from '../game/progression';
import { isLocked } from '../game/missionFlow';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Photo } from '../components/Photo';
import { sfx } from '../lib/sound';

function useCountUp(target: number, ms = 1200, delay = 600) {
  const [v, setV] = useState(0);
  useEffect(() => {
    let raf = 0;
    const start = performance.now() + delay;
    const step = (t: number) => {
      const p = Math.min(1, Math.max(0, (t - start) / ms));
      setV(Math.round(target * (1 - Math.pow(1 - p, 3))));
      if (p < 1) raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [target, ms, delay]);
  return v;
}

export function Overlays() {
  const { overlays } = useStore();
  const o = overlays[0];
  if (!o) return null;
  return <OverlayView key={JSON.stringify(o).slice(0, 80) + overlays.length} o={o} />;
}

function OverlayView({ o }: { o: Overlay }) {
  switch (o.kind) {
    case 'incoming': return <Incoming o={o} />;
    case 'passed': return <Passed o={o} />;
    case 'failed': return <Failed o={o} />;
    case 'levelup': return <LevelUp level={o.level} />;
  }
}

function Incoming({ o }: { o: Extract<Overlay, { kind: 'incoming' }> }) {
  const { world, session, dismissOverlay, openMission, act } = useStore();
  const m = world?.missions.find((x) => x.id === o.mission.id) ?? o.mission;
  const from = world?.profiles.find((p) => p.id === m.created_by) ?? null;
  const c = CAT[m.category];
  const locked = isLocked(m, session?.userId ?? '', Date.now());
  return (
    <div className="ov ov-incoming" style={{ ['--c' as string]: c.color }}>
      <div className="ov-incoming-glow" />
      <div className="hud ov-kicker">Incoming mission</div>
      <div className="caller">
        <span className="ring r1" /><span className="ring r2" /><span className="ring r3" />
        <Avatar p={from} size={120} />
      </div>
      <div className="hud dim" style={{ fontSize: 16 }}>{from?.name} is calling…</div>
      <div className="display ov-incoming-title">{locked ? 'Classified' : m.title}</div>
      <div className="row hud" style={{ gap: 12, justifyContent: 'center' }}>
        <span style={{ color: c.color }}><Icon name={locked ? 'lock' : c.icon} size={15} /> {m.assignee === null ? 'Co-op' : c.label}</span>
        <span style={{ color: 'var(--gold)' }}>+{m.xp_reward} XP</span>
        <span className="cash">+{formatCash(m.cash_reward)}</span>
      </div>
      <div className="call-buttons">
        <button className="call-btn decline" onClick={() => { dismissOverlay(); void act(m, 'decline'); }}><Icon name="x" size={30} /><span className="hud">Decline</span></button>
        <button className="call-btn view" onClick={() => { dismissOverlay(); openMission(m.id); }}><Icon name="eye" size={28} /><span className="hud">Briefing</span></button>
        <button className="call-btn accept" onClick={() => { dismissOverlay(); void act(m, 'accept'); }}><Icon name="check" size={30} /><span className="hud">Accept</span></button>
      </div>
    </div>
  );
}

function Passed({ o }: { o: Extract<Overlay, { kind: 'passed' }> }) {
  const { dismissOverlay } = useStore();
  const m = o.mission;
  const xp = useCountUp(m.xp_reward);
  const cash = useCountUp(m.cash_reward);
  useEffect(() => { sfx.passed(); }, []);
  return (
    <div className="ov ov-cinema" onClick={dismissOverlay}>
      <div className="letterbox top" /><div className="letterbox bottom" />
      {m.proof_path && <div className="ov-bg-photo"><Photo path={m.proof_path} /></div>}
      <div className="ov-center">
        <div className="display passed-title">Mission<br />Passed</div>
        <div className="passed-sub hud">{m.title}</div>
        <div className="passed-rewards">
          <div className="display" style={{ color: 'var(--gold)' }}>+{xp} XP</div>
          <div className="display cash">+{formatCash(cash)}</div>
        </div>
        {m.reward_text && <div className="passed-bonus hud"><Icon name="gift" size={16} /> {m.reward_text}</div>}
        <div className="hud mute tap-hint">Tap to continue</div>
      </div>
    </div>
  );
}

function Failed({ o }: { o: Extract<Overlay, { kind: 'failed' }> }) {
  const { dismissOverlay } = useStore();
  useEffect(() => { sfx.failed(); }, []);
  return (
    <div className="ov ov-cinema failed" onClick={dismissOverlay}>
      <div className="letterbox top" /><div className="letterbox bottom" />
      <div className="ov-center">
        <div className="display failed-title">Mission Failed</div>
        <div className="passed-sub hud">{o.mission.title}</div>
        <div className="hud dim" style={{ marginTop: 10 }}>The clock ran out.</div>
        <div className="hud mute tap-hint">Tap to continue</div>
      </div>
    </div>
  );
}

function LevelUp({ level }: { level: number }) {
  const { dismissOverlay } = useStore();
  useEffect(() => { sfx.levelUp(); }, []);
  return (
    <div className="ov ov-cinema levelup" onClick={dismissOverlay}>
      <div className="ov-center">
        <div className="hud" style={{ letterSpacing: '0.4em', color: 'var(--gold)' }}>Rank up</div>
        <div className="display levelup-num sunset-text">{level}</div>
        <div className="display" style={{ fontSize: 34 }}>{rankTitle(level)}</div>
        <div className="hud mute tap-hint">Tap to continue</div>
      </div>
    </div>
  );
}
