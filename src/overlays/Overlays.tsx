import { useEffect, useState } from 'react';
import { useStore, type Overlay } from '../store';
import { CAT } from '../game/categories';
import { rankTitle, formatCash } from '../game/progression';
import { isLocked } from '../game/missionFlow';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { confirmAsk } from '../components/Confirm';
import { Photo } from '../components/Photo';
import { sfx } from '../lib/sound';
import { categoryLabel, formatMoney, monthLabel, monthSummary } from '../game/money';
import { monthSavings } from '../game/savings';
import { fill, plural, useT } from '../i18n';
import { fmtNum, fmtShortDay } from '../i18n/format';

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
    case 'month': return <MonthRecap month={o.month} />;
    case 'gift': return <GiftUnlocked o={o} />;
  }
}

function Incoming({ o }: { o: Extract<Overlay, { kind: 'incoming' }> }) {
  const t = useT();
  const { world, session, dismissOverlay, openMission, act } = useStore();
  const m = world?.missions.find((x) => x.id === o.mission.id) ?? o.mission;
  const from = world?.profiles.find((p) => p.id === m.created_by) ?? null;
  const c = CAT[m.category];
  const locked = isLocked(m, session?.userId ?? '', Date.now());
  return (
    <div className="ov ov-incoming" style={{ ['--c' as string]: c.color }}>
      <div className="ov-incoming-glow" />
      <div className="hud ov-kicker">{t.overlay.incoming}</div>
      <div className="caller">
        <span className="ring r1" /><span className="ring r2" /><span className="ring r3" />
        <Avatar p={from} size={120} />
      </div>
      <div className="hud dim" style={{ fontSize: 16 }}>{fill(t.overlay.calling, { name: from?.name ?? '' })}</div>
      <div className="display ov-incoming-title">{locked ? t.overlay.classified : m.title}</div>
      <div className="row hud" style={{ gap: 12, justifyContent: 'center' }}>
        <span style={{ color: c.color }}><Icon name={locked ? 'lock' : c.icon} size={15} /> {m.assignee === null ? t.overlay.coop : c.label}</span>
        <span style={{ color: 'var(--gold)' }}>+{m.xp_reward} XP</span>
        <span className="cash">+{formatCash(m.cash_reward)}</span>
      </div>
      <div className="call-buttons">
        <button className="call-btn decline" onClick={async () => { if (!(await confirmAsk({ title: t.mission.declineTitle, body: t.mission.partnerTold, ok: t.mission.declineOk }))) return; dismissOverlay(); void act(m, 'decline'); }}><Icon name="x" size={30} /><span className="hud">{t.mission.decline}</span></button>
        <button className="call-btn view" onClick={() => { dismissOverlay(); openMission(m.id); }}><Icon name="eye" size={28} /><span className="hud">{t.overlay.briefing}</span></button>
        <button className="call-btn accept" onClick={() => { dismissOverlay(); void act(m, 'accept'); }}><Icon name="check" size={30} /><span className="hud">{t.mission.accept}</span></button>
      </div>
    </div>
  );
}

function Passed({ o }: { o: Extract<Overlay, { kind: 'passed' }> }) {
  const t = useT();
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
        <div className="display passed-title">{t.overlay.passed.split('<br>').map((w, i) => <span key={i}>{i > 0 && <br />}{w}</span>)}</div>
        <div className="passed-sub hud">{m.title}</div>
        <div className="passed-rewards">
          <div className="display" style={{ color: 'var(--gold)' }}>+{xp} XP</div>
          <div className="display cash">+{formatCash(cash)}</div>
        </div>
        {m.reward_text && <div className="passed-bonus hud"><Icon name="gift" size={16} /> {m.reward_text}</div>}
        <div className="hud mute tap-hint">{t.overlay.tapContinue}</div>
      </div>
    </div>
  );
}

function Failed({ o }: { o: Extract<Overlay, { kind: 'failed' }> }) {
  const t = useT();
  const { dismissOverlay } = useStore();
  useEffect(() => { sfx.failed(); }, []);
  return (
    <div className="ov ov-cinema failed" onClick={dismissOverlay}>
      <div className="letterbox top" /><div className="letterbox bottom" />
      <div className="ov-center">
        <div className="display failed-title">{t.overlay.failed}</div>
        <div className="passed-sub hud">{o.mission.title}</div>
        <div className="hud dim" style={{ marginTop: 10 }}>{t.overlay.clockRanOut}</div>
        <div className="hud mute tap-hint">{t.overlay.tapContinue}</div>
      </div>
    </div>
  );
}

function LevelUp({ level }: { level: number }) {
  const t = useT();
  const { dismissOverlay } = useStore();
  useEffect(() => { sfx.levelUp(); }, []);
  return (
    <div className="ov ov-cinema levelup" onClick={dismissOverlay}>
      <div className="ov-center">
        <div className="hud" style={{ letterSpacing: '0.4em', color: 'var(--gold)' }}>{t.overlay.rankUp}</div>
        <div className="display levelup-num sunset-text">{level}</div>
        <div className="display" style={{ fontSize: 34 }}>{rankTitle(level)}</div>
        <div className="hud mute tap-hint">{t.overlay.tapContinue}</div>
      </div>
    </div>
  );
}

function GiftUnlocked({ o }: { o: Extract<Overlay, { kind: 'gift' }> }) {
  const t = useT();
  const { world, dismissOverlay, setTab } = useStore();
  const from = world?.profiles.find((p) => p.id === o.gift.giver) ?? null;
  useEffect(() => { sfx.levelUp(); }, []);
  return (
    <div className="ov ov-cinema ov-gift" onClick={dismissOverlay}>
      <div className="ov-center" onClick={(e) => e.stopPropagation()}>
        <div className="gift-burst"><Icon name="gift" size={64} /></div>
        <div className="hud" style={{ letterSpacing: '0.4em', color: 'var(--gold)' }}>{t.overlay.giftUnlocked}</div>
        <div className="hud dim" style={{ marginTop: 6 }}>{o.achievement}</div>
        <div className="display gift-text">{o.gift.text}</div>
        <div className="row hud dim" style={{ gap: 8, justifyContent: 'center' }}><Avatar p={from} size={26} /> {from ? fill(t.overlay.fromName, { name: from.name }) : t.overlay.fromPartner}</div>
        <div className="row" style={{ gap: 10, marginTop: 20, justifyContent: 'center' }}>
          <button className="btn ghost" onClick={() => { dismissOverlay(); setTab('phone'); }}>{t.overlay.seeVouchers}</button>
          <button className="btn primary" onClick={dismissOverlay}>{t.overlay.continue}</button>
        </div>
      </div>
    </div>
  );
}

function MonthRecap({ month }: { month: string }) {
  const t = useT();
  const { world, dismissOverlay } = useStore();
  const sm = world ? monthSummary(world, month) : null;
  const saved = useCountUp(Math.round(Math.abs(sm?.saved ?? 0)), 1400, 700);
  useEffect(() => { if (sm && sm.saved >= 0) sfx.passed(); else sfx.failed(); }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!world || !sm) return null;
  const people = world.profiles.map((p) => ({ p, t: sm.byUser[p.id] ?? { made: 0, spent: 0, saved: 0 } }));
  const diff = sm.saved - sm.previous.saved;
  const hadPrevious = sm.previous.made > 0 || sm.previous.spent > 0;
  const sv = monthSavings(world.savings, month);
  return (
    <div className="ov ov-cinema recap" onClick={dismissOverlay}>
      <div className="ov-center recap-inner" onClick={(e) => e.stopPropagation()}>
        <div className="hud recap-kicker">{t.overlay.monthComplete}</div>
        <div className="display recap-month">{monthLabel(month, 'long')}</div>
        <div className="label" style={{ marginTop: 14 }}>{sm.saved >= 0 ? t.overlay.leftOver : t.overlay.overspent}</div>
        <div className="display recap-saved">{sm.saved < 0 ? '−' : ''}{formatMoney(saved)}</div>
        {sm.goal != null && (
          <div className={`recap-goal hud ${sm.goalMet ? 'met' : ''}`}>
            <Icon name={sm.goalMet ? 'trophy' : 'target'} size={15} /> {sm.goalMet ? fill(t.overlay.goalSmashed, { goal: formatMoney(sm.goal) }) : fill(t.overlay.goalShort, { amt: formatMoney(sm.goal - sm.saved), goal: formatMoney(sm.goal) })}
          </div>
        )}
        <div className="recap-grid">
          <div><div className="label">{t.overlay.made}</div><div className="hud recap-num tnum">{formatMoney(sm.made)}</div></div>
          <div><div className="label">{t.overlay.spent}</div><div className="hud recap-num tnum">{formatMoney(sm.spent)}</div></div>
          <div><div className="label">{t.overlay.kept}</div><div className="hud recap-num">{fmtNum(sm.savingsRate, { style: 'percent', maximumFractionDigits: 0 })}</div></div>
        </div>
        <div className="recap-people">
          {people.map(({ p, t: u }) => (
            <div key={p.id} className="recap-person">
              <Avatar p={p} size={34} />
              <div className="hud" style={{ fontSize: 15 }}>{p.name}</div>
              <div className="hud dim tnum" style={{ fontSize: 13 }}>+{formatMoney(u.made)} / −{formatMoney(u.spent)}</div>
            </div>
          ))}
        </div>
        <div className="recap-facts">
          {sv && (
            <div className="recap-savings"><Icon name="piggy" size={15} /> {fill(t.overlay.savings, { amt: formatMoney(sv.end) })}{' '}
              {sv.growth != null ? fill(t.overlay.growth, { amt: `${sv.growth >= 0 ? '+' : '−'}${formatMoney(Math.abs(sv.growth))}` })
                : sv.updatedThisMonth ? t.overlay.startingBalance
                : fill(t.overlay.lastUpdated, { date: fmtShortDay(sv.lastUpdate + 'T12:00') })}
            </div>
          )}
          {hadPrevious && <div><Icon name="stats" size={15} /> {diff >= 0 ? fill(t.overlay.moreLeft, { amt: formatMoney(diff) }) : fill(t.overlay.lessLeft, { amt: formatMoney(-diff) })}</div>}
          {sm.topSpend && <div><Icon name="cash" size={15} /> {fill(t.overlay.biggestSpend, { cat: categoryLabel('spent', sm.topSpend.category), amt: formatMoney(sm.topSpend.amount) })}</div>}
          {sm.bestDay && sm.bestDay.saved > 0 && <div><Icon name="star" size={15} /> {fill(t.overlay.bestDay, { date: fmtShortDay(sm.bestDay.day + 'T12:00'), amt: formatMoney(sm.bestDay.saved) })}</div>}
          <div><Icon name="target" size={15} /> {plural(t.overlay.missionsPassed, sm.missionsPassed)} · {plural(t.overlay.daysLogged, sm.daysLogged)}</div>
        </div>
        <button className="btn primary" style={{ marginTop: 20 }} onClick={dismissOverlay}>{t.overlay.continue}</button>
      </div>
    </div>
  );
}
