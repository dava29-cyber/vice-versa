import { useMemo, useState } from 'react';
import { useBusy } from '../lib/useBusy';
import { useStore } from '../store';
import { backend } from '../backend';
import { achievementsFor } from '../game/achievements';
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

export function ProgressScreen() {
  const s = useStore();
  const { world, session, me, partner, totals } = s;
  const uid = session?.userId ?? '';
  const today = dayKey(Date.now());
  const pt = useMemo(() => (world && partner ? playerTotals(world, partner.id) : null), [world, partner]);
  const [whose, setWhose] = useState<'me' | 'partner'>('me');
  const [giftFor_, setGiftFor] = useState<Achievement | null>(null);
  const showPartner = whose === 'partner' && !!partner;
  const achUser = showPartner ? partner!.id : uid;
  const achievements = useMemo(() => (world ? achievementsFor(world, achUser) : []), [world, achUser]);
  if (!world || !totals || !me) return null;

  const challenges = dailyChallenges(uid, today);
  const doneToday = new Set(world.dailies.filter((d) => d.user_id === uid && d.day === today).map((d) => d.challenge_key));
  const partnerToday = partner ? world.dailies.filter((d) => d.user_id === partner.id && d.day === today).length : 0;
  const unlocked = achievements.filter((a) => a.unlocked).length;
  const lv = totals.level;

  const completeDaily = async (key: string, xp: number, cash: number) => {
    sfx.cash();
    await s.run(() => backend.completeDaily(today, key), `+${xp} XP · +$${cash}`);
  };

  return (
    <div className="screen">
      <div className="screen-header"><h1 className="display">Stats</h1></div>

      <div className="level-hero card rise">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="grow">
            <div className="hud dim" style={{ fontSize: 13 }}>Rank</div>
            <div className="display sunset-text" style={{ fontSize: 40 }}>{rankTitle(lv.level)}</div>
          </div>
          <div className="level-num">
            <div className="hud dim" style={{ fontSize: 12 }}>Level</div>
            <div className="display" style={{ fontSize: 64 }}>{lv.level}</div>
          </div>
        </div>
        <XpBar progress={lv.progress} height={10} />
        <div className="row hud dim" style={{ fontSize: 13, justifyContent: 'space-between', marginTop: 6 }}>
          <span>{totals.xp} XP</span><span>{lv.next - totals.xp} XP to level {lv.level + 1}</span>
        </div>
      </div>

      {partner && pt && (
        <>
          <div className="section-title">Head to head</div>
          <div className="card h2h">
            {[{ p: me, t: totals }, { p: partner, t: pt }].map(({ p, t }) => (
              <div key={p.id} className="h2h-side">
                <Avatar p={p} size={56} level={t.level.level} />
                <div className="hud" style={{ fontSize: 18 }}>{p.name}</div>
                <div className="display" style={{ fontSize: 30, color: p.color }}>{t.xp}</div>
                <div className="hud dim" style={{ fontSize: 12 }}>XP</div>
                <div className="hud dim" style={{ fontSize: 13 }}>{t.completed} done · {formatCash(t.cash)}</div>
              </div>
            ))}
            <div className="h2h-bar">
              <div style={{ flex: Math.max(totals.xp, 1), background: me.color }} />
              <div style={{ flex: Math.max(pt.xp, 1), background: partner.color }} />
            </div>
          </div>
        </>
      )}

      <div className="section-title">Daily challenges <span className="mute">· resets at midnight</span></div>
      <div className="col">
        {challenges.map((c) => {
          const done = doneToday.has(c.key);
          return (
            <div key={c.key} className={`card daily ${done ? 'done' : ''}`}>
              <div className="grow">
                <div className="display" style={{ fontSize: 20 }}>{c.title}</div>
                <div className="dim" style={{ fontSize: 14 }}>{c.desc}</div>
                <div className="hud" style={{ fontSize: 13, marginTop: 4 }}><span style={{ color: 'var(--gold)' }}>+{c.xp} XP</span> <span className="cash">+${c.cash}</span></div>
              </div>
              {done ? <span className="daily-check"><Icon name="check" size={22} /></span> : <button className="btn sm good" onClick={() => completeDaily(c.key, c.xp, c.cash)}>Done</button>}
            </div>
          );
        })}
        {partner && <div className="hud dim center" style={{ fontSize: 13 }}>{partner.name} has finished {partnerToday}/3 today</div>}
      </div>

      <div className="section-title">Career</div>
      <div className="stat-grid">
        <Stat label="Missions passed" value={totals.completed} />
        <Stat label="Success rate" value={`${Math.round(totals.successRate * 100)}%`} />
        <Stat label="Streak" value={`${totals.streak}d`} accent="var(--orange)" />
        <Stat label="Sent &amp; taken on" value={totals.sent} />
        <Stat label="Photo proofs" value={totals.proofs} />
        <Stat label="Cash earned" value={formatCash(totals.earned)} accent="var(--cash)" />
      </div>

      <div className="section-title">Achievements <span className="mute">· {unlocked}/{achievements.length}</span></div>
      {partner && (
        <div className="seg" style={{ marginBottom: 10 }}>
          <button className={`seg-btn hud ${!showPartner ? 'on' : ''}`} onClick={() => setWhose('me')}>Mine</button>
          <button className={`seg-btn hud ${showPartner ? 'on' : ''}`} onClick={() => setWhose('partner')}>{partner.name}</button>
        </div>
      )}
      {showPartner && <div className="dim" style={{ fontSize: 14, marginBottom: 10 }}>Promise {partner!.name} a real gift for an achievement. It lands in their vouchers the moment they unlock it.</div>}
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
                  <span>{!showPartner && g.surprise && state === 'waiting' ? 'Gift waiting' : g.text}</span>
                </div>
              )}
              {showPartner && !a.unlocked && canEditGift(g, world) && (
                <button className="ach-gift-btn hud" onClick={() => setGiftFor(a)}>{g ? 'Edit gift' : 'Set a gift'}</button>
              )}
            </div>
          );
        })}
      </div>
      {giftFor_ && partner && <GiftSheet a={giftFor_} recipient={partner.id} recipientName={partner.name} onClose={() => setGiftFor(null)} />}
    </div>
  );
}

function GiftSheet({ a, recipient, recipientName, onClose }: { a: Achievement; recipient: string; recipientName: string; onClose: () => void }) {
  const s = useStore();
  const existing = giftFor(s.world!, recipient, a.id);
  const [text, setText] = useState(existing?.text ?? '');
  const [surprise, setSurprise] = useState(existing?.surprise ?? false);
  const [busy, guard] = useBusy();
  const save = () => guard(async () => {
    const ok = await s.run(async () => { await backend.setGift({ recipient, achievement_id: a.id, text: text.trim(), surprise }); return true; }, 'Gift set');
    if (!ok) return; // refused: keep the sheet open, tell no one
    void backend.notify(recipient, '🎁 A gift is waiting', surprise
      ? `${s.me?.name ?? 'Your partner'} hid a surprise behind “${a.title}”`
      : `Unlock “${a.title}” to get: ${text.trim()}`);
    onClose();
  });
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body gift-sheet">
        <div className="hud dim">Gift for {recipientName}</div>
        <div className="display" style={{ fontSize: 28 }}>{a.title}</div>
        <div className="dim" style={{ fontSize: 14 }}>{a.desc}</div>
        <div className="col" style={{ marginTop: 12 }}>
          <div className="field"><label>The gift</label>
            <input className="input" maxLength={80} placeholder="e.g. Dinner anywhere you like" value={text} onChange={(e) => setText(e.target.value)} /></div>
          <div className="toggle-row" onClick={() => setSurprise(!surprise)}>
            <Icon name="eye" />
            <div className="grow"><div style={{ fontWeight: 600 }}>Keep it a surprise</div><div className="dim" style={{ fontSize: 13 }}>{recipientName} only sees “Gift waiting” until it unlocks</div></div>
            <span className={`toggle ${surprise ? 'on' : ''}`} />
          </div>
          <button className="btn primary block" disabled={!text.trim() || busy} onClick={save}>{existing ? 'Save gift' : 'Promise this gift'}</button>
          {existing && <button className="btn ghost block" onClick={async () => { if (!(await confirmAsk({ title: 'Remove this gift?', ok: 'Remove' }))) return; await s.run(() => backend.deleteGift(existing.id), 'Gift removed'); onClose(); }}>Remove gift</button>}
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
