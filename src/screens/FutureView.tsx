// Future Together: the couple's bigger goals. A goal has a date, notes, steps (planner to-dos with who takes care
// of each, which can turn into missions) and, if it costs money, one of their shared savings goals from the Bank.
// Nothing here is scored: no XP for income or saving, and nothing is lost when a date slips.
import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { backend } from '../backend';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { XpBar } from '../components/XpBar';
import { confirmAsk } from '../components/Confirm';
import { useBusy } from '../lib/useBusy';
import { sfx } from '../lib/sound';
import { fill, plural, pushText, useT } from '../i18n';
import { fmtDate } from '../i18n/format';
import { futureView, sortFutures, unlinkedSavingsGoals, type FutureView as View } from '../game/future';
import { goalView } from '../game/finance';
import { amountInput, formatMoney } from '../game/money';
import { isLocked } from '../game/missionFlow';
import { dayKey } from '../game/stats';
import { FUTURE_ICONS, type FutureGoal, type Task, type World } from '../game/types';
import { TaskSheet, TodoRow } from './PlanView';

const longDay = (d: string) => fmtDate(d, { day: 'numeric', month: 'long', year: 'numeric' });
const SAVED = 'linear-gradient(90deg,#2fa8d0,#7fe0ff)';

type Open =
  | { kind: 'goal'; id: string }
  | { kind: 'edit'; goal: FutureGoal | null }
  | { kind: 'step'; task: Task | null; goalId: string };

export function FutureView() {
  const t = useT();
  const { world, session } = useStore();
  const [open, setOpen] = useState<Open | null>(null);
  const uid = session?.userId ?? '';
  const today = dayKey(Date.now());
  const views = useMemo(() => (world ? sortFutures(world.futures).map((g) => futureView(g, world, today)) : []), [world, today]);
  if (!world) return null;
  const active = views.filter((v) => !v.goal.done_at), achieved = views.filter((v) => v.goal.done_at);
  // a step or an edit opened from a goal goes back to it
  const back = (goalId: string | null) => setOpen(goalId && world.futures.some((g) => g.id === goalId) ? { kind: 'goal', id: goalId } : null);
  const shown = open?.kind === 'goal' ? views.find((v) => v.goal.id === open.id) : undefined;

  return (
    <div className="future">
      <div className="section-title row" style={{ justifyContent: 'space-between' }}>
        <span>{t.future.title}</span>
        <button className="btn sm ghost" onClick={() => setOpen({ kind: 'edit', goal: null })}><Icon name="plus" size={15} /> {t.future.newGoal}</button>
      </div>
      {active.length === 0 && <div className="card empty-card dim">{t.future.empty}</div>}
      <div className="col" style={{ gap: 10 }}>
        {active.map((v) => <FutureCard key={v.goal.id} v={v} onOpen={() => setOpen({ kind: 'goal', id: v.goal.id })} />)}
      </div>
      {achieved.length > 0 && (
        <details className="done-goals">
          <summary className="hud dim">{t.future.achieved} · {achieved.length}</summary>
          <div className="col" style={{ gap: 10, marginTop: 8 }}>
            {achieved.map((v) => <FutureCard key={v.goal.id} v={v} onOpen={() => setOpen({ kind: 'goal', id: v.goal.id })} />)}
          </div>
        </details>
      )}
      {shown && (
        <GoalSheet v={shown} world={world} uid={uid} today={today} onClose={() => setOpen(null)}
          onEdit={() => setOpen({ kind: 'edit', goal: shown.goal })}
          onStep={(task) => setOpen({ kind: 'step', task, goalId: shown.goal.id })} />
      )}
      {open?.kind === 'edit' && (
        <EditSheet goal={open.goal} world={world} uid={uid}
          onClose={(id) => back(id ?? open.goal?.id ?? null)} />
      )}
      {open?.kind === 'step' && <TaskSheet task={open.task} goalId={open.goalId} onClose={(left) => (left ? setOpen(null) : back(open.goalId))} />}
    </div>
  );
}

function dateLine(v: View, t: ReturnType<typeof useT>): { text: string; cls: string } | null {
  const g = v.goal;
  if (g.done_at) return { text: fill(t.future.achievedOn, { date: longDay(g.done_at.slice(0, 10)) }), cls: 'ok' };
  if (!g.target_day || v.daysLeft == null) return null;
  const by = fill(t.future.byDate, { date: longDay(g.target_day) });
  if (v.daysLeft < 0) return { text: `${by} · ${plural(t.future.daysLate, -v.daysLeft)}`, cls: 'warn' };
  if (v.daysLeft === 0) return { text: `${by} · ${t.future.dayIsToday}`, cls: 'ok' };
  return { text: `${by} · ${plural(t.future.daysLeft, v.daysLeft)}`, cls: 'dim' };
}

function FutureCard({ v, onOpen }: { v: View; onOpen: () => void }) {
  const t = useT();
  const g = v.goal;
  const when = dateLine(v, t);
  return (
    <button className={`card future-card ${g.done_at ? 'achieved' : ''}`} onClick={onOpen}>
      <div className="row future-head">
        <span className="future-icon"><Icon name={g.icon} size={22} /></span>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="future-title">{g.title}</div>
          {when && <div className={`hud future-when ${when.cls}`}>{when.text}</div>}
        </div>
        <span className="display tnum future-pct" aria-label={fill(t.future.progressAria, { n: v.pct })}>{v.pct}%</span>
      </div>
      <XpBar progress={v.pct / 100} height={8} />
      <div className="future-facts hud dim">
        <span><Icon name="circle-check" size={14} /> {v.total ? plural(t.future.steps, v.total, { done: v.done }) : t.future.noSteps}</span>
        {v.money && <span><Icon name="piggy" size={14} /> {fill(t.future.moneyLine, { saved: formatMoney(v.money.saved), target: formatMoney(v.money.goal.target) })}</span>}
      </div>
    </button>
  );
}

function GoalSheet({ v, world, uid, today, onClose, onEdit, onStep }: {
  v: View; world: World; uid: string; today: string; onClose: () => void; onEdit: () => void; onStep: (task: Task | null) => void;
}) {
  const t = useT();
  const s = useStore();
  const [busy, guard] = useBusy();
  const g = v.goal;
  const when = dateLine(v, t);
  const partner = world.profiles.find((p) => p.id !== uid);
  const me = world.profiles.find((p) => p.id === uid);

  const setDone = (done: boolean) => guard(async () => {
    const ok = await s.run(async () => { await backend.updateFuture(g.id, { done_at: done ? new Date().toISOString() : null }); return true; }, done ? t.future.doneToast : t.future.saved);
    if (!ok) return;
    if (done) {
      sfx.cash();
      if (partner) s.notify(partner.id, (d) => pushText(d.push.futureDone, { title: g.title, name: me?.name ?? d.common.partner }), '/?tab=progress&future', 'future');
    }
  });
  const openBank = () => { sessionStorage.setItem('vv-bank-focus', 'goals'); s.setTab('bank'); onClose(); };

  return (
    <Sheet onClose={onClose} tall>
      <div className="sheet-body future-sheet">
        <div className="row" style={{ alignItems: 'flex-start', gap: 12 }}>
          <span className="future-icon big"><Icon name={g.icon} size={28} /></span>
          <div className="grow" style={{ minWidth: 0 }}>
            <div className="display future-sheet-title">{g.title}</div>
            {when && <div className={`hud future-when ${when.cls}`}>{when.text}</div>}
          </div>
          <button className="icon-btn" aria-label={t.future.edit} onClick={onEdit}><Icon name="edit" size={18} /></button>
        </div>
        {g.note && <div className="dim future-note">{g.note}</div>}
        <div className="future-progress">
          <XpBar progress={v.pct / 100} height={12} />
          <div className="display tnum" aria-label={fill(t.future.progressAria, { n: v.pct })}>{v.pct}%</div>
        </div>

        {v.money && (
          <div className="card future-money">
            <div className="row">
              <Icon name="piggy" size={18} />
              <span className="grow hud">{v.money.goal.title || t.bank.savingsGoal}</span>
              <button className="hud link-btn" onClick={openBank}>{t.future.openBank}</button>
            </div>
            <div className="row" style={{ alignItems: 'baseline', marginTop: 6 }}>
              <span className="display tnum goal-saved">{formatMoney(v.money.saved)}</span>
              <span className="hud dim" style={{ marginLeft: 6 }}>/ {formatMoney(v.money.goal.target)}</span>
            </div>
            <XpBar progress={v.money.pct} height={8} color={SAVED} />
          </div>
        )}

        <div className="section-title row" style={{ justifyContent: 'space-between' }}>
          <span>{t.future.stepsTitle}{v.total > 0 && <span className="dim tnum"> · {v.done}/{v.total}</span>}</span>
          <button className="btn sm ghost" onClick={() => onStep(null)}><Icon name="plus" size={15} /> {t.future.addStep}</button>
        </div>
        {v.milestones.length === 0
          ? <div className="card empty-card dim">{t.future.stepsHint}</div>
          : (
            <div className="col" style={{ gap: 8 }}>
              {v.milestones.map((m) => <TodoRow key={m.id} task={m} world={world} uid={uid} today={today} inGoal onOpen={() => onStep(m)} />)}
            </div>
          )}

        {v.missions.length > 0 && (
          <>
            <div className="section-title">{t.future.missions}</div>
            <div className="col" style={{ gap: 6 }}>
              {v.missions.map((m) => (
                <button key={m.id} className="card future-mission" onClick={() => { s.openMission(m.id); onClose(); }}>
                  <Icon name="target" size={16} />
                  <span className="grow">{isLocked(m, uid) ? t.jobs.classified : m.title}</span>
                  <span className={`status-tag hud st-${m.status}`}>{t.jobs.status[m.status as keyof typeof t.jobs.status] ?? m.status}</span>
                </button>
              ))}
            </div>
          </>
        )}

        {g.done_at
          ? <button className="btn ghost block" style={{ marginTop: 18 }} disabled={busy} onClick={() => setDone(false)}>{t.future.reopen}</button>
          : <button className="btn primary block" style={{ marginTop: 18 }} disabled={busy} onClick={() => setDone(true)}><Icon name="trophy" size={16} /> {t.future.markDone}</button>}
      </div>
    </Sheet>
  );
}

type Money = { kind: 'none' } | { kind: 'link'; id: string } | { kind: 'new' };

function EditSheet({ goal, world, uid, onClose }: { goal: FutureGoal | null; world: World; uid: string; onClose: (id?: string) => void }) {
  const t = useT();
  const s = useStore();
  const today = dayKey(Date.now());
  const [title, setTitle] = useState(goal?.title ?? '');
  const [icon, setIcon] = useState(goal?.icon ?? 'star');
  const [day, setDay] = useState(goal?.target_day ?? '');
  const [note, setNote] = useState(goal?.note ?? '');
  const [money, setMoney] = useState<Money>(goal?.savings_goal_id ? { kind: 'link', id: goal.savings_goal_id } : { kind: 'none' });
  const [target, setTarget] = useState('');
  const [busy, guard] = useBusy();
  // the goal's own savings goal stays offered, with the shared ones nobody uses yet
  const offered = useMemo(() => {
    const free = unlinkedSavingsGoals(world).filter((x) => !x.done_at);
    const own = goal?.savings_goal_id ? world.goals.find((x) => x.id === goal.savings_goal_id) : undefined;
    return own ? [own, ...free.filter((x) => x.id !== own.id)] : free;
  }, [world, goal]);
  const amount = Number(target);
  const valid = title.trim().length > 0 && title.trim().length <= 60 && note.length <= 500
    && (money.kind !== 'new' || (amount > 0 && amount < 10_000_000_000));

  const save = () => guard(async () => {
    if (!valid) return;
    const id = await s.run(async () => {
      let savings_goal_id = money.kind === 'link' ? money.id : null;
      if (money.kind === 'new') {
        savings_goal_id = await backend.addGoal({
          owner: null, title: title.trim(), target: Math.round(amount * 100) / 100, target_day: day || null, tracks: 'set_aside', note: '',
        });
      }
      const f = { title: title.trim(), icon, target_day: day || null, note: note.trim(), savings_goal_id };
      if (goal) { await backend.updateFuture(goal.id, f); return goal.id; }
      return backend.addFuture(f);
    }, goal ? t.future.saved : t.future.added);
    if (!id) return;
    if (!goal) {
      sfx.cash();
      const partner = world.profiles.find((p) => p.id !== uid);
      const me = world.profiles.find((p) => p.id === uid);
      if (partner) s.notify(partner.id, (d) => pushText(d.push.futureAdded, { name: me?.name ?? d.common.partner, title: title.trim() }), '/?tab=progress&future', 'future');
    }
    onClose(id);
  });
  const remove = () => guard(async () => {
    if (!goal || !(await confirmAsk({ title: fill(t.future.deleteTitle, { title: goal.title }), body: t.future.deleteBody, ok: t.common.delete }))) return;
    const ok = await s.run(async () => { await backend.deleteFuture(goal.id); return true; }, t.future.deleted);
    if (ok) onClose();
  });

  const radio = (on: boolean, pick: () => void, head: string, hint: string, key: string) => (
    <button key={key} role="radio" aria-checked={on} className={`level-card card ${on ? 'on' : ''}`} onClick={pick}>
      <div className="grow" style={{ textAlign: 'left', minWidth: 0 }}>
        <div className="hud" style={{ fontSize: 14 }}>{head}</div>
        <div className="dim" style={{ fontSize: 13 }}>{hint}</div>
      </div>
      <span className={`radio ${on ? 'on' : ''}`} />
    </button>
  );

  return (
    <Sheet onClose={() => onClose()} tall>
      <div className="sheet-body future-edit">
        <div className="display" style={{ fontSize: 28 }}>{goal ? t.future.edit : t.future.newGoal}</div>
        <div className="field" style={{ marginTop: 10 }}><label>{t.future.what}</label>
          <input className="input" data-autofocus maxLength={60} placeholder={t.future.whatPh} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field"><label>{t.future.icon}</label>
          <div className="icon-grid" role="radiogroup" aria-label={t.future.icon}>
            {FUTURE_ICONS.map((k) => (
              <button key={k} role="radio" aria-checked={icon === k} aria-label={t.future.iconNames[k as keyof typeof t.future.iconNames]}
                className={`icon-pick ${icon === k ? 'on' : ''}`} onClick={() => setIcon(k)}><Icon name={k} size={20} /></button>
            ))}
          </div>
        </div>
        <div className="field"><label>{t.future.when}</label>
          <input className="input" type="date" aria-label={t.future.when} min={goal?.target_day && goal.target_day < today ? goal.target_day : today} value={day} onChange={(e) => setDay(e.target.value)} />
        </div>
        {day && <button className="hud link-btn" onClick={() => setDay('')}>{t.future.noDate}</button>}
        <div className="field"><label>{t.future.note}</label>
          <textarea className="input" maxLength={500} rows={3} placeholder={t.future.notePh} value={note} onChange={(e) => setNote(e.target.value)} />
        </div>
        <div className="field"><label>{t.future.money}</label>
          <div className="col" style={{ gap: 6 }} role="radiogroup" aria-label={t.future.money}>
            {radio(money.kind === 'none', () => setMoney({ kind: 'none' }), t.future.moneyNone, t.future.moneyNoneHint, 'none')}
            {offered.map((x) => {
              const gv = goalView(x, world, today);
              return radio(money.kind === 'link' && money.id === x.id, () => setMoney({ kind: 'link', id: x.id }),
                x.title || t.bank.savingsGoal, fill(t.future.moneyLine, { saved: formatMoney(gv.saved), target: formatMoney(x.target) }), x.id);
            })}
            {radio(money.kind === 'new', () => setMoney({ kind: 'new' }), t.future.moneyNew, t.future.moneyNewHint, 'new')}
          </div>
          {money.kind === 'new' && (
            <div className="field" style={{ marginTop: 8 }}><label>{t.future.moneyTarget}</label>
              <input className="input" inputMode="decimal" placeholder="10000" value={target} onChange={(e) => setTarget(amountInput(e.target.value))} />
            </div>
          )}
          <div className="mute hud" style={{ fontSize: 11, marginTop: 6 }}>{t.future.moneyShared}</div>
        </div>
        {goal ? (
          <div className="sheet-actions">
            <button className="btn bad" disabled={busy} onClick={remove}><Icon name="trash" size={16} /> {t.common.delete}</button>
            <button className="btn grow primary" disabled={!valid || busy} onClick={save}>{t.bank.saveChanges}</button>
          </div>
        ) : (
          <button className="btn block primary" style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>{t.future.create}</button>
        )}
      </div>
    </Sheet>
  );
}
