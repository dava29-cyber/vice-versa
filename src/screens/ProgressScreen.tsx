import { useMemo, useState } from 'react';
import { useBusy } from '../lib/useBusy';
import { useStore } from '../store';
import { backend } from '../backend';
import { achievementsFor, togetherFor } from '../game/achievements';
import { dailyChallenges } from '../game/daily';
import { dayKey, playerTotals } from '../game/stats';
import { rankTitle, formatCash } from '../game/progression';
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

  return (
    <div className="screen">
      <div className="screen-header"><h1 className="display">{view === 'future' ? t.future.tab : t.nav.stats}</h1><div className="head-actions"><ChatButton /><Bell /></div></div>
      <div className="seg view-switch" role="tablist">
        {STATS_VIEWS.map((v) => (
          <button key={v} role="tab" aria-selected={view === v} className={`seg-btn hud ${view === v ? 'on' : ''}`} onClick={() => pickView(v)}>
            <Icon name={VIEW_ICON[v]} size={16} /> {v === 'future' ? t.future.tab : t.nav.stats}
          </button>
        ))}
      </div>
      {view === 'future' ? <FutureView /> : (<>

      <div className="level-hero card rise">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="grow">
            <div className="hud dim" style={{ fontSize: 13 }}>{t.progress.rank}</div>
            <div className="display sunset-text" style={{ fontSize: 40 }}>{rankTitle(lv.level)}</div>
          </div>
          <div className="level-num">
            <div className="hud dim" style={{ fontSize: 12 }}>{t.progress.level}</div>
            <div className="display" style={{ fontSize: 64 }}>{lv.level}</div>
          </div>
        </div>
        <XpBar progress={lv.progress} height={10} />
        <div className="row hud dim" style={{ fontSize: 13, justifyContent: 'space-between', marginTop: 6 }}>
          <span>{totals.xp} XP</span><span>{fill(t.progress.toLevel, { xp: lv.next - totals.xp, n: lv.level + 1 })}</span>
        </div>
      </div>

      {partner && pt && (
        <>
          <div className="section-title">{t.progress.h2h}</div>
          <div className="card h2h">
            {[{ p: me, x: totals }, { p: partner, x: pt }].map(({ p, x }) => (
              <div key={p.id} className="h2h-side">
                <Avatar p={p} size={56} level={x.level.level} />
                <div className="hud" style={{ fontSize: 18 }}>{p.name}</div>
                <div className="display" style={{ fontSize: 30, color: p.color }}>{x.xp}</div>
                <div className="hud dim" style={{ fontSize: 12 }}>XP</div>
                <div className="hud dim" style={{ fontSize: 13 }}>{fill(t.progress.doneCash, { n: x.completed, cash: formatCash(x.cash) })}</div>
              </div>
            ))}
            <div className="h2h-bar">
              <div style={{ flex: Math.max(totals.xp, 1), background: me.color }} />
              <div style={{ flex: Math.max(pt.xp, 1), background: partner.color }} />
            </div>
          </div>
        </>
      )}

      <div className="section-title">{t.progress.daily} <span className="mute">· {t.progress.resets}</span></div>
      <div className="col">
        {challenges.map((c) => {
          const done = doneToday.has(c.key);
          return (
            <div key={c.key} className={`card daily ${done ? 'done' : ''}`}>
              <div className="grow">
                <div className="display" style={{ fontSize: 20 }}>{c.title}</div>
                <div className="dim" style={{ fontSize: 14 }}>{c.desc}</div>
                <div className="hud" style={{ fontSize: 13, marginTop: 4 }}><span style={{ color: 'var(--gold)' }}>+{c.xp} XP</span> <span className="cash">+{formatCash(c.cash)}</span></div>
              </div>
              {done ? <span className="daily-check"><Icon name="check" size={22} /></span> : <button className="btn sm good" onClick={() => completeDaily(c.key, c.xp, c.cash)}>{t.common.done}</button>}
            </div>
          );
        })}
        {partner && <div className="hud dim center" style={{ fontSize: 13 }}>{fill(t.progress.partnerToday, { name: partner.name, n: partnerToday })}</div>}
      </div>

      <div className="section-title">{t.progress.career}</div>
      <div className="stat-grid">
        <Stat label={t.progress.passed} value={totals.completed} />
        <Stat label={t.progress.successRate} value={`${Math.round(totals.successRate * 100)}%`} />
        <Stat label={t.progress.streak} value={fill(t.progress.streakVal, { n: totals.streak })} accent="var(--orange)" />
        <Stat label={t.progress.sentTaken} value={totals.sent} />
        <Stat label={t.progress.proofs} value={totals.proofs} />
        <Stat label={t.progress.cashEarned} value={formatCash(totals.earned)} accent="var(--cash)" />
      </div>

      {partner && (<>
        <div className="section-title">{t.progress.together} <span className="mute">· {us.filter((a) => a.unlocked).length}/{us.length}</span></div>
        <div className="dim" style={{ fontSize: 14, marginBottom: 10 }}>{t.progress.togetherHint}</div>
        <div className="ach-grid ach-together">
          {us.map((a) => (
            <div key={a.id} className={`ach ${a.unlocked ? 'on' : ''}`}>
              <div className="ach-ico"><Icon name={a.icon} size={24} /></div>
              <div className="hud" style={{ fontSize: 14, lineHeight: 1.1 }}>{a.title}</div>
              <div className="dim" style={{ fontSize: 12, lineHeight: 1.2 }}>{a.desc}</div>
              {!a.unlocked && <XpBar progress={a.progress / a.target} height={3} />}
            </div>
          ))}
        </div>
      </>)}
      <div className="section-title">{t.progress.achievements} <span className="mute">· {unlocked}/{achievements.length}</span></div>
      {partner && (
        <div className="seg" style={{ marginBottom: 10 }}>
          <button className={`seg-btn hud ${!showPartner ? 'on' : ''}`} onClick={() => setWhose('me')}>{t.progress.mine}</button>
          <button className={`seg-btn hud ${showPartner ? 'on' : ''}`} onClick={() => setWhose('partner')}>{partner.name}</button>
        </div>
      )}
      {showPartner && <div className="dim" style={{ fontSize: 14, marginBottom: 10 }}>{fill(t.progress.promise, { name: partner!.name })}</div>}
      <div className="ach-grid">
        {achievements.map((a) => {
          const g = giftFor(world, achUser, a.id);
          const state = g ? giftState(g, world) : null;
          return (
            <div key={a.id} className={`ach ${a.unlocked ? 'on' : ''} ${g ? 'has-gift' : ''}`}>
              <div className="ach-ico"><Icon name={a.icon} size={24} /></div>
              <div className="hud" style={{ fontSize: 14, lineHeight: 1.1 }}>{a.title}</div>
              <div className="dim" style={{ fontSize: 12, lineHeight: 1.2 }}>{a.desc}</div>
              {!a.unlocked && <XpBar progress={a.progress / a.target} height={3} />}
              {g && (
                <div className="ach-gift">
                  <Icon name={state === 'redeemed' ? 'check' : 'gift'} size={13} />
                  <span>{!showPartner && g.surprise && state === 'waiting' ? t.progress.giftWaiting : g.text}</span>
                </div>
              )}
              {showPartner && !a.unlocked && canEditGift(g, world) && (
                <button className="ach-gift-btn hud" onClick={() => setGiftFor(a)}>{g ? t.progress.editGift : t.progress.setGift}</button>
              )}
            </div>
          );
        })}
      </div>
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
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.progress.keepSurprise}</div><div className="dim" style={{ fontSize: 13 }}>{fill(t.progress.surpriseHint, { name: recipientName })}</div></div>
            <span className={`toggle ${surprise ? 'on' : ''}`} />
          </div>
          <button className="btn primary block" disabled={!text.trim() || busy} onClick={save}>{existing ? t.progress.saveGift : t.progress.promiseGift}</button>
          {existing && <button className="btn ghost block" onClick={async () => { if (!(await confirmAsk({ title: t.progress.removeTitle, ok: t.progress.remove }))) return; await s.run(() => backend.deleteGift(existing.id), t.progress.giftRemoved); onClose(); }}>{t.progress.removeGift}</button>}
        </div>
      </div>
    </Sheet>
  );
}

function Stat({ label, value, accent }: { label: string; value: string | number; accent?: string }) {
  return (
    <div className="stat card">
      <div className="display" style={{ fontSize: 30, color: accent }}>{value}</div>
      <div className="hud dim" style={{ fontSize: 12 }}>{label}</div>
    </div>
  );
}
