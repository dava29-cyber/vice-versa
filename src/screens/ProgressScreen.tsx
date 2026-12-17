import { useMemo, useState } from 'react';
import { useBusy } from '../lib/useBusy';
import { useStore } from '../store';
import { backend } from '../backend';
import { achievementsFor, togetherFor } from '../game/achievements';
import { dailyChallenges } from '../game/daily';
import { dayKey, playerTotals } from '../game/stats';
import { rankTitle, formatCash } from '../game/progression';
import { GameCash, Group, ScreenHeader } from '../components/ui';
import { Avatar } from '../components/Avatar';
import { XpBar } from '../components/XpBar';
import { Icon } from '../components/Icon';
import { sfx } from '../lib/sound';
import { canEditGift, giftFor, giftState } from '../game/gifts';
import { Sheet } from '../components/Sheet';
import { confirmAsk } from '../components/Confirm';
import type { Achievement } from '../game/achievements';
import { fill, pushText, type Dict, useT } from '../i18n';
import { FutureView } from './FutureView';
import { Bell } from '../components/Bell';
import { ChatButton } from '../components/ChatButton';

type StatsView = 'stats' | 'future';
const STATS_VIEWS: StatsView[] = ['stats', 'future'];
const VIEW_ICON: Record<StatsView, string> = { stats: 'stats', future: 'star' };

export function ProgressScreen() {
  const t = useT();
  const s = useStore();
  const { world, session, me, partner, totals } = s;
  const uid = session?.userId ?? '';
  const today = dayKey(Date.now());
  const pt = useMemo(() => (world && partner ? playerTotals(world, partner.id) : null), [world, partner]);
  const [whose, setWhose] = useState<'me' | 'partner'>('me');
  const [giftFor_, setGiftFor] = useState<Achievement | null>(null);
  const [showLocked, setShowLocked] = useState(false);
  const [careerMore, setCareerMore] = useState(false);
  const [view, setView] = useState<StatsView>(() => {
    if (/[?&]future\b/.test(location.search)) return 'future';
    return localStorage.getItem('vv-stats-view') === 'future' ? 'future' : 'stats';
  });
  const pickView = (v: StatsView) => { setView(v); localStorage.setItem('vv-stats-view', v); };
  const showPartner = whose === 'partner' && !!partner;
  const achUser = showPartner ? partner!.id : uid;
  const achievements = useMemo(() => (world ? achievementsFor(world, achUser) : []), [world, achUser]);
  const us = useMemo(() => (world ? togetherFor(world) : []), [world]);
  if (!world || !totals || !me) return null;

  const challenges = dailyChallenges(uid, today);
  const doneToday = new Set(world.dailies.filter((d) => d.user_id === uid && d.day === today).map((d) => d.challenge_key));
  const partnerToday = partner ? world.dailies.filter((d) => d.user_id === partner.id && d.day === today).length : 0;
  const unlocked = achievements.filter((a) => a.unlocked).length;
  const lv = totals.level;

  const completeDaily = async (key: string, xp: number, cash: number) => {
    sfx.cash();
    await s.run(() => backend.completeDaily(today, key), `+${xp} XP · +${formatCash(cash)}`);
  };

  // unlocked first; the plain locked ones fold behind "+N locked". On the partner's tab they stay open:
  // that tab is there to promise gifts on locked achievements. A locked one with a gift on it always shows.
  const hasGift = (a: Achievement) => !!giftFor(world, achUser, a.id);
  const ordered = [...achievements.filter((a) => a.unlocked), ...achievements.filter((a) => !a.unlocked && hasGift(a)), ...achievements.filter((a) => !a.unlocked && !hasGift(a))];
  const folded = showPartner || showLocked ? 0 : achievements.filter((a) => !a.unlocked && !hasGift(a)).length;
  const shown = ordered.slice(0, ordered.length - folded);
  const tile = (a: Achievement, extra?: React.ReactNode, cls = '') => (
    <div key={a.id} className={`ach ${a.unlocked ? 'on' : ''} ${cls}`}>
      <div className="ach-ico"><Icon name={a.icon} size={20} /></div>
      <div className="ach-title hud">{a.title}</div>
      <div className="ach-desc dim">{a.desc}</div>
      {!a.unlocked && <XpBar progress={a.progress / a.target} height={3} />}
      {extra}
    </div>
  );

  return (
    <div className="screen stats">
      <ScreenHeader title={view === 'future' ? t.future.tab : t.nav.stats} actions={<><ChatButton /><Bell /></>} />
      <div className="seg view-switch" role="tablist">
        {STATS_VIEWS.map((v) => (
          <button key={v} role="tab" aria-selected={view === v} className={`seg-btn hud ${view === v ? 'on' : ''}`} onClick={() => pickView(v)}>
            <Icon name={VIEW_ICON[v]} size={16} /> {v === 'future' ? t.future.tab : t.nav.stats}
          </button>
        ))}
      </div>
      {view === 'future' ? <FutureView /> : (<>

      <section className="level-hero card rise">
        <div className="hero-rank">
          <div className="grow">
            <div className="hud dim hero-label">{t.progress.rank}</div>
            <div className="display sunset-text hero-title">{rankTitle(lv.level)}</div>
          </div>
          <div className="level-num">
            <div className="hud dim hero-label">{t.progress.level}</div>
            <div className="display hero-level">{lv.level}</div>
          </div>
        </div>
        <XpBar progress={lv.progress} height={10} />
        <div className="hero-xp hud dim">
          <span>{totals.xp} XP</span><span>{fill(t.progress.toLevel, { xp: lv.next - totals.xp, n: lv.level + 1 })}</span>
        </div>
        {partner && pt && (
          <div className="h2h" aria-label={t.progress.h2h}>
            {[{ p: me, x: totals }, { p: partner, x: pt }].map(({ p, x }, i) => (
              <div key={p.id} className={`h2h-side ${i ? 'them' : 'us'}`}>
                <Avatar p={p} size={36} level={x.level.level} />
                <div className="h2h-who">
                  <div className="h2h-name hud">{p.name}</div>
                  <div className="h2h-xp display" style={{ color: p.color }}>{x.xp} <span className="hud dim">XP</span></div>
                </div>
                <div className="h2h-done hud dim" aria-label={fill(t.progress.doneCash, { n: x.completed, cash: formatCash(x.cash) })}><Icon name="check" size={13} /> {x.completed} · <GameCash n={x.cash} /></div>
              </div>
            ))}
            <div className="h2h-bar">
              <div style={{ flex: Math.max(totals.xp, 1), background: me.color }} />
              <div style={{ flex: Math.max(pt.xp, 1), background: partner.color }} />
            </div>
          </div>
        )}
      </section>

      <Group label={<>{t.progress.daily} <span className="mute">· {t.progress.resets}</span></>} className="dailies"
        footer={partner ? fill(t.progress.partnerToday, { name: partner.name, n: partnerToday }) : undefined}>
        {challenges.map((c) => {
          const done = doneToday.has(c.key);
          return (
            <div key={c.key} className={`row-item daily ${done ? 'done' : ''}`}>
              <div className="row-main">
                <div className="row-title">{c.title}</div>
                <div className="row-detail daily-desc">{c.desc}</div>
              </div>
              <div className="daily-act">
                {done ? <span className="daily-check" aria-label={t.common.done}><Icon name="check" size={20} /></span> : <button className="btn sm good" onClick={() => completeDaily(c.key, c.xp, c.cash)}>{t.common.done}</button>}
                <div className="daily-reward hud"><span className="daily-xp">+{c.xp} XP</span> <GameCash n={c.cash} sign="+" /></div>
              </div>
            </div>
          );
        })}
      </Group>

      <div className="section-title career-head">{t.progress.career}<button className="career-more hud" onClick={() => setCareerMore(true)}>{t.progress.moreStats}</button></div>
      <div className="stat-grid career">
        <Stat label={t.progress.passed} value={totals.completed} />
        <Stat label={t.progress.successRate} value={`${Math.round(totals.successRate * 100)}%`} />
        <Stat label={t.progress.streak} value={fill(t.progress.streakVal, { n: totals.streak })} accent="var(--orange)" />
      </div>
      {careerMore && (
        <Sheet onClose={() => setCareerMore(false)}>
          <div className="sheet-body career-sheet">
            <div className="display sheet-title">{t.progress.career}</div>
            <div className="stat-grid">
              <Stat label={t.progress.sentTaken} value={totals.sent} />
              <Stat label={t.progress.proofs} value={totals.proofs} />
              <Stat label={t.progress.cashEarned} value={<GameCash n={totals.earned} />} />
            </div>
          </div>
        </Sheet>
      )}

      {partner && (<>
        <div className="section-title">{t.progress.together} <span className="mute">· {us.filter((a) => a.unlocked).length}/{us.length}</span></div>
        <div className="dim stats-hint">{t.progress.togetherHint}</div>
        <div className="ach-grid ach-together">
          {[...us.filter((a) => a.unlocked), ...us.filter((a) => !a.unlocked)].map((a) => tile(a))}
        </div>
      </>)}
      <div className="section-title">{t.progress.achievements} <span className="mute">· {unlocked}/{achievements.length}</span></div>
      {partner && (
        <div className="seg ach-whose">
          <button className={`seg-btn hud ${!showPartner ? 'on' : ''}`} onClick={() => setWhose('me')}>{t.progress.mine}</button>
          <button className={`seg-btn hud ${showPartner ? 'on' : ''}`} onClick={() => setWhose('partner')}>{partner.name}</button>
        </div>
      )}
      {showPartner && <div className="dim stats-hint">{fill(t.progress.promise, { name: partner!.name })}</div>}
      <div className="ach-grid ach-mine">
        {shown.map((a) => {
          const g = giftFor(world, achUser, a.id);
          const state = g ? giftState(g, world) : null;
          return tile(a, <>
            {g && (
              <div className="ach-gift">
                <Icon name={state === 'redeemed' ? 'check' : 'gift'} size={13} />
                <span>{!showPartner && g.surprise && state === 'waiting' ? t.progress.giftWaiting : g.text}</span>
              </div>
            )}
            {showPartner && !a.unlocked && canEditGift(g, world) && (
              <button className="ach-gift-btn hud" onClick={() => setGiftFor(a)}>{g ? t.progress.editGift : t.progress.setGift}</button>
            )}
          </>, g ? 'has-gift' : '');
        })}
      </div>
      {!showPartner && (folded > 0 || showLocked) && (
        <button className="btn ghost block ach-more" aria-expanded={showLocked} onClick={() => setShowLocked(!showLocked)}>
          {showLocked ? t.progress.hideLocked : fill(t.progress.lockedMore, { n: folded })}
        </button>
      )}
      {giftFor_ && partner && <GiftSheet a={giftFor_} recipient={partner.id} recipientName={partner.name} onClose={() => setGiftFor(null)} />}
      </>)}
    </div>
  );
}

function GiftSheet({ a, recipient, recipientName, onClose }: { a: Achievement; recipient: string; recipientName: string; onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const existing = giftFor(s.world!, recipient, a.id);
  const [text, setText] = useState(existing?.text ?? '');
  const [surprise, setSurprise] = useState(existing?.surprise ?? false);
  const [busy, guard] = useBusy();
  const save = () => guard(async () => {
    const ok = await s.run(async () => { await backend.setGift({ recipient, achievement_id: a.id, text: text.trim(), surprise }); return true; }, t.progress.giftSet);
    if (!ok) return; // refused: keep the sheet open, tell no one
    // in the recipient's language, achievement name included
    const who = s.me?.name;
    s.notify(recipient, (d) => pushText(surprise ? d.push.giftSurprise : d.push.giftWaiting, {
      name: who ?? d.common.partner, title: d.ach[a.id as keyof Dict['ach']]?.title ?? a.title, text: text.trim(),
    }));
    onClose();
  });
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body gift-sheet">
        <div className="hud dim">{fill(t.progress.giftFor, { name: recipientName })}</div>
        <div className="display" style={{ fontSize: 28 }}>{a.title}</div>
        <div className="dim" style={{ fontSize: 14 }}>{a.desc}</div>
        <div className="col" style={{ marginTop: 12 }}>
          <div className="field"><label>{t.progress.theGift}</label>
            <input className="input" maxLength={80} placeholder={t.progress.giftPh} value={text} onChange={(e) => setText(e.target.value)} /></div>
          <div className="toggle-row" onClick={() => setSurprise(!surprise)}>
            <Icon name="eye" />
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.progress.keepSurprise}</div><div className="dim" style={{ fontSize: 14 }}>{fill(t.progress.surpriseHint, { name: recipientName })}</div></div>
            <span className={`toggle ${surprise ? 'on' : ''}`} />
          </div>
          <button className="btn primary block" disabled={!text.trim() || busy} onClick={save}>{existing ? t.progress.saveGift : t.progress.promiseGift}</button>
          {existing && <button className="btn ghost block" onClick={async () => { if (!(await confirmAsk({ title: t.progress.removeTitle, ok: t.progress.remove }))) return; await s.run(() => backend.deleteGift(existing.id), t.progress.giftRemoved); onClose(); }}>{t.progress.removeGift}</button>}
        </div>
      </div>
    </Sheet>
  );
}

function Stat({ label, value, accent }: { label: string; value: React.ReactNode; accent?: string }) {
  return (
    <div className="stat card">
      <div className="display stat-value" style={{ color: accent }}>{value}</div>
      <div className="hud dim stat-label">{label}</div>
    </div>
  );
}
