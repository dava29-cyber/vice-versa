import { useMemo } from 'react';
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

export function ProgressScreen() {
  const s = useStore();
  const { world, session, me, partner, totals } = s;
  const uid = session?.userId ?? '';
  const today = dayKey(Date.now());
  const pt = useMemo(() => (world && partner ? playerTotals(world, partner.id) : null), [world, partner]);
  const achievements = useMemo(() => (world ? achievementsFor(world, uid) : []), [world, uid]);
  if (!world || !totals || !me) return null;

  const challenges = dailyChallenges(uid, today);
  const doneToday = new Set(world.dailies.filter((d) => d.user_id === uid && d.day === today).map((d) => d.challenge_key));
  const partnerToday = partner ? world.dailies.filter((d) => d.user_id === partner.id && d.day === today).length : 0;
  const unlocked = achievements.filter((a) => a.unlocked).length;
  const lv = totals.level;

  const completeDaily = async (key: string, xp: number, cash: number) => {
    sfx.cash();
    await s.run(() => backend.completeDaily({ day: today, challenge_key: key, xp, cash, proof_path: null }), `+${xp} XP · +$${cash}`);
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
        <Stat label="Missions sent" value={totals.sent} />
        <Stat label="Photo proofs" value={totals.proofs} />
        <Stat label="Cash earned" value={formatCash(totals.earned)} accent="var(--cash)" />
      </div>

      <div className="section-title">Achievements <span className="mute">· {unlocked}/{achievements.length}</span></div>
      <div className="ach-grid">
        {achievements.map((a) => (
          <div key={a.id} className={`ach ${a.unlocked ? 'on' : ''}`}>
            <div className="ach-ico"><Icon name={a.icon} size={24} /></div>
            <div className="hud" style={{ fontSize: 14, lineHeight: 1.1 }}>{a.title}</div>
            <div className="dim" style={{ fontSize: 12, lineHeight: 1.2 }}>{a.desc}</div>
            {!a.unlocked && <XpBar progress={a.progress / a.target} height={3} />}
          </div>
        ))}
      </div>
    </div>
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
