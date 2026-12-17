// Savings goals: several at once, shared or personal, each with an amount and an optional date.
// Progress is real (money put aside, or real balances); the pace and the date are estimates and say so.
import { ShareToChat } from '../../components/ShareToChat';
import { useMemo, useState } from 'react';
import { useStore } from '../../store';
import { backend } from '../../backend';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/Sheet';
import { XpBar } from '../../components/XpBar';
import { confirmAsk } from '../../components/Confirm';
import { useBusy } from '../../lib/useBusy';
import { sfx } from '../../lib/sound';
import { fill, useT } from '../../i18n';
import { fmtDate } from '../../i18n/format';
import { goalView, setAsideTotal, type GoalView } from '../../game/finance';
import { savingsTotal } from '../../game/savings';
import { amountInput, formatMoney } from '../../game/money';
import { dayKey } from '../../game/stats';
import { GOAL_TRACKS, type GoalTracks, type SavingsGoal, type World } from '../../game/types';
import { OwnerTag, SAVED_COLOR, WhoseChips, shortDay } from './common';

const monthYear = (d: string) => fmtDate(d, { month: 'long', year: 'numeric' });

export function GoalsTab({ world, uid, today }: { world: World; uid: string; today: string }) {
  const t = useT();
  const [editing, setEditing] = useState<SavingsGoal | 'new' | null>(null);
  const [moving, setMoving] = useState<SavingsGoal | null>(null);
  const views = useMemo(() => world.goals.map((g) => goalView(g, world, today)), [world, today]);
  const open = views.filter((v) => !v.goal.done_at), done = views.filter((v) => v.goal.done_at);
  const aside = setAsideTotal(world), total = savingsTotal(world.savings);
  return (
    <>
      <div className="section-title row" style={{ justifyContent: 'space-between' }}>
        <span>{t.finance.goals}</span>
        <button className="btn sm ghost" onClick={() => setEditing('new')}><Icon name="plus" size={15} /> {t.finance.newGoal}</button>
      </div>
      {world.goals.some((g) => g.tracks === 'set_aside') && (
        <div className={`hud aside-line ${aside > total ? 'warn' : 'dim'}`}>
          {fill(t.finance.setAsideLine, { amt: formatMoney(aside), total: formatMoney(total) })}
          {aside > total && <div>{t.finance.overAside}</div>}
        </div>
      )}
      {open.length === 0 && <div className="card empty-card dim">{t.finance.goalsHint}</div>}
      <div className="col" style={{ gap: 10 }}>
        {open.map((v) => <GoalCard key={v.goal.id} v={v} world={world} uid={uid} onEdit={() => setEditing(v.goal)} onMove={() => { sfx.tap(); setMoving(v.goal); }} />)}
      </div>
      {open.length > 0 && <div className="mute hud center" style={{ fontSize: 11, marginTop: 8 }}>{t.finance.estimateNote}</div>}
      {done.length > 0 && (
        <details className="done-goals">
          <summary className="hud dim">{t.finance.doneGoals} · {done.length}</summary>
          <div className="col" style={{ gap: 10, marginTop: 8 }}>
            {done.map((v) => <GoalCard key={v.goal.id} v={v} world={world} uid={uid} onEdit={() => setEditing(v.goal)} onMove={() => setMoving(v.goal)} />)}
          </div>
        </details>
      )}
      {editing && <GoalSheet goal={editing === 'new' ? null : editing} uid={uid} onClose={() => setEditing(null)} />}
      {moving && <MoveSheet goal={moving} today={today} onClose={() => setMoving(null)} />}
    </>
  );
}

function GoalCard({ v, world, uid, onEdit, onMove }: { v: GoalView; world: World; uid: string; onEdit: () => void; onMove: () => void }) {
  const t = useT();
  const g = v.goal;
  const mine = g.owner == null || g.owner === uid;
  const title = g.title.trim() || t.bank.savingsGoal;
  const share = g.owner == null ? <ShareToChat type="goal" id={g.id} title={title} className="icon-only" /> : null;
  const canMove = g.tracks === 'set_aside' && mine && !g.done_at;
  return (
    <div className={`card goal-card ${v.reached ? 'reached' : ''}`}>
      <button className="goal-head" disabled={!mine} onClick={onEdit} aria-label={fill(t.bank.change, { what: title })}>
        <Icon name={g.tracks === 'set_aside' ? 'piggy' : 'target'} size={20} />
        <span className="grow goal-title">{title}</span>
        <OwnerTag owner={g.owner} world={world} uid={uid} />
        {mine && <Icon name="edit" size={14} className="entry-edit" />}
      </button>
      <div className="row" style={{ alignItems: 'baseline', marginTop: 8 }}>
        <span className="display tnum goal-saved">{formatMoney(v.saved)}</span>
        <span className="hud dim grow" style={{ marginLeft: 6 }}>/ {formatMoney(g.target)}</span>
        {v.reached && <span className="goal-badge"><Icon name="check" size={14} /> {t.finance.goalReached}</span>}
      </div>
      <XpBar progress={v.pct} height={8} color="linear-gradient(90deg,#2fa8d0,#7fe0ff)" />
      <div className="goal-foot">
        <div className="hud dim goal-tracks">{t.finance.tracks[g.tracks]}{g.tracks === 'account' ? ` · ${g.owner ? fill(t.finance.personalOf, { name: world.profiles.find((p) => p.id === g.owner)?.name ?? '' }) : t.bank.joint}` : ''}</div>
        {!canMove && share}
      </div>
      {!v.reached && (
        <div className="goal-estimate">
          <div className="hud">
            {v.perMonth == null ? <span className="dim">{t.finance.noPace}</span>
              : v.perMonth <= 0 ? <span className="dim">{t.finance.noPaceDown}</span>
              : <>{fill(t.finance.paceLine, { amt: formatMoney(v.perMonth) })}{v.eta && <> · {fill(t.finance.etaLine, { date: monthYear(v.eta) })}</>}</>}
          </div>
          {g.target_day && (
            <div className={`hud ${v.late || v.onTrack === false ? 'warn' : v.onTrack ? 'ok' : 'dim'}`}>
              {v.late ? `${t.finance.lateGoal} (${shortDay(g.target_day)})`
                : <>{fill(t.finance.byDate, { date: shortDay(g.target_day), amt: formatMoney(v.needPerMonth ?? 0) })}{v.onTrack != null && <> · {v.onTrack ? t.finance.onTrack : t.finance.behind}</>}</>}
            </div>
          )}
        </div>
      )}
      {g.note && <div className="dim goal-note">{g.note}</div>}
      {canMove && (
        <div className="goal-actions">
          <button className="btn sm grow" style={{ background: SAVED_COLOR, color: '#fff' }} onClick={onMove}><Icon name="piggy" size={16} /> {t.finance.putAside}</button>
          {share}
        </div>
      )}
      {v.reached && mine && !g.done_at && <DoneButton goal={g} />}
    </div>
  );
}

function DoneButton({ goal }: { goal: SavingsGoal }) {
  const t = useT();
  const s = useStore();
  const [busy, guard] = useBusy();
  return (
    <button className="btn sm ghost block" style={{ marginTop: 8 }} disabled={busy}
      onClick={() => guard(async () => { await s.run(() => backend.updateGoal(goal.id, { done_at: new Date().toISOString() }), t.finance.goalSaved); })}>
      <Icon name="trophy" size={15} /> {t.finance.markDone}
    </button>
  );
}

function GoalSheet({ goal, uid, onClose }: { goal: SavingsGoal | null; uid: string; onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const [owner, setOwner] = useState<string | null>(goal ? goal.owner : null);
  const [title, setTitle] = useState(goal?.title ?? '');
  const [target, setTarget] = useState(goal ? String(goal.target) : '');
  const [day, setDay] = useState(goal?.target_day ?? '');
  const [tracks, setTracks] = useState<GoalTracks>(goal?.tracks ?? 'set_aside');
  const [note, setNote] = useState(goal?.note ?? '');
  const [busy, guard] = useBusy();
  const value = Number(target);
  const valid = value > 0 && value < 10_000_000_000 && title.trim().length <= 60;
  const save = () => guard(async () => {
    if (!valid) return;
    const g = { owner, title: title.trim(), target: Math.round(value * 100) / 100, target_day: day || null, tracks, note: note.trim() };
    const ok = await s.run(async () => {
      if (goal) await backend.updateGoal(goal.id, { title: g.title, target: g.target, target_day: g.target_day, tracks: g.tracks, note: g.note });
      else await backend.addGoal(g);
      return true;
    }, t.finance.goalSaved);
    if (ok) { if (!goal) sfx.cash(); onClose(); }
  });
  const remove = () => guard(async () => {
    if (!goal || !(await confirmAsk({ title: fill(t.calendar.deleteTitle, { title: goal.title || t.bank.savingsGoal }), body: t.finance.deleteGoalBody, ok: t.common.delete }))) return;
    const ok = await s.run(async () => { await backend.deleteGoal(goal.id); return true; }, t.finance.goalRemoved);
    if (ok) onClose();
  });
  const reopen = () => guard(async () => {
    if (!goal) return;
    const ok = await s.run(async () => { await backend.updateGoal(goal.id, { done_at: null }); return true; }, t.finance.goalSaved);
    if (ok) onClose();
  });
  return (
    <Sheet onClose={onClose} accent={SAVED_COLOR}>
      <div className="sheet-body goal-sheet">
        <div className="display" style={{ fontSize: 28 }}>{goal ? t.finance.editGoal : t.finance.newGoal}</div>
        {!goal && <div className="field" style={{ marginTop: 10 }}><label>{t.finance.whoseMoney}</label><WhoseChips value={owner} onChange={setOwner} uid={uid} /></div>}
        <div className="field" style={{ marginTop: goal ? 10 : 0 }}><label>{t.finance.goalTitle}</label>
          <input className="input" data-autofocus maxLength={60} placeholder={t.finance.goalTitlePh} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field grow"><label>{t.finance.goalTarget}</label><input className="input" inputMode="decimal" placeholder="5000" value={target} onChange={(e) => setTarget(amountInput(e.target.value))} /></div>
          <div className="field grow"><label>{t.finance.goalDate}</label><input className="input" type="date" min={dayKey(Date.now())} value={day} onChange={(e) => setDay(e.target.value)} /></div>
        </div>
        <div className="field"><label>{t.finance.goalTracks}</label>
          <div className="col" style={{ gap: 6 }} role="radiogroup" aria-label={t.finance.goalTracks}>
            {GOAL_TRACKS.map((k) => (
              <button key={k} role="radio" aria-checked={tracks === k} className={`level-card card ${tracks === k ? 'on' : ''}`} onClick={() => setTracks(k)}>
                <div className="grow" style={{ textAlign: 'left' }}>
                  <div className="hud" style={{ fontSize: 14 }}>{t.finance.tracks[k]}</div>
                  <div className="dim" style={{ fontSize: 13 }}>{t.finance.tracksHint[k]}</div>
                </div>
                <span className={`radio ${tracks === k ? 'on' : ''}`} />
              </button>
            ))}
          </div>
        </div>
        <div className="field"><label>{t.finance.goalNote}</label><input className="input" maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        {goal ? (
          <div className="sheet-actions">
            <button className="btn bad" disabled={busy} onClick={remove}><Icon name="trash" size={16} /> {t.common.delete}</button>
            {goal.done_at && <button className="btn ghost" disabled={busy} onClick={reopen}>{t.finance.reopen}</button>}
            <button className="btn grow primary" disabled={!valid || busy} onClick={save}>{t.bank.saveChanges}</button>
          </div>
        ) : (
          <button className="btn block primary" style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>{t.finance.saveGoal}</button>
        )}
      </div>
    </Sheet>
  );
}

function MoveSheet({ goal, today, onClose }: { goal: SavingsGoal; today: string; onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const [dir, setDir] = useState<1 | -1>(1);
  const [amount, setAmount] = useState('');
  const [day, setDay] = useState(today);
  const [busy, guard] = useBusy();
  const value = Number(amount);
  const valid = value > 0 && value < 1_000_000_000;
  const title = goal.title.trim() || t.bank.savingsGoal;
  const save = () => guard(async () => {
    if (!valid) return;
    const amt = Math.round(value * 100) / 100;
    const ok = await s.run(async () => { await backend.addGoalMove({ goal_id: goal.id, day, amount: dir * amt, note: '' }); return true; },
      fill(dir > 0 ? t.finance.moveSaved : t.finance.moveTaken, { amt: formatMoney(amt) }));
    if (ok) { if (dir > 0) sfx.cash(); onClose(); }
  });
  return (
    <Sheet onClose={onClose} accent={SAVED_COLOR}>
      <div className="sheet-body move-sheet">
        <div className="display" style={{ fontSize: 28 }}>{fill(t.finance.moveTitle, { title })}</div>
        <p className="dim" style={{ marginTop: 4 }}>{t.finance.moveHint}</p>
        <div className="seg" style={{ marginTop: 10 }}>
          <button className={`seg-btn hud ${dir > 0 ? 'on' : ''}`} onClick={() => setDir(1)}>{t.finance.putAside}</button>
          <button className={`seg-btn hud ${dir < 0 ? 'on' : ''}`} onClick={() => setDir(-1)}>{t.finance.takeOut}</button>
        </div>
        <div className="amount-wrap">
          <span className="display">{dir > 0 ? '+' : '−'}$</span>
          <input className="amount-input display" data-autofocus inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(amountInput(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </div>
        <div className="field" style={{ marginTop: 12 }}><label>{t.calendar.day}</label><input className="input" type="date" max={today} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></div>
        <button className="btn block primary" style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>{dir > 0 ? t.finance.putAside : t.finance.takeOut}{valid ? ` ${formatMoney(value)}` : ''}</button>
      </div>
    </Sheet>
  );
}
