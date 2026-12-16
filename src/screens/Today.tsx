// The couple's home screen, at the top of the Phone: what needs me, today, what's next, and our nearest goal.
// Everything is computed from what the app already holds (game/dashboard.ts); each row opens where it's done.
import { useMemo } from 'react';
import { useStore } from '../store';
import { Icon } from '../components/Icon';
import { XpBar } from '../components/XpBar';
import { fill, plural, useT } from '../i18n';
import { capFirst, fmtClock, fmtDate } from '../i18n/format';
import { todayPlan, type Need } from '../game/dashboard';
import { daysBetween } from '../game/finance';
import { whenLabel, type CalItem } from '../game/calendar';
import { dayKey } from '../game/stats';
import { focusBills, focusCalendar } from './CalendarView';

const NEED_ICON: Record<Need['kind'], string> = { invites: 'heart', offered: 'send', review: 'camera', decide: 'scale', tasks: 'check', bills: 'receipt', arcade: 'game' };

export function Today({ onDecide }: { onDecide: () => void }) {
  const t = useT();
  const s = useStore();
  const { world, session } = s;
  const uid = session?.userId ?? '';
  const today = dayKey(Date.now());
  const plan = useMemo(() => (world ? todayPlan(world, uid, today) : null), [world, uid, today]);
  if (!world || !plan) return null;

  const jobs = (view: 'list' | 'plan') => { localStorage.setItem('vv-jobs-view', view); s.setTab('jobs'); };
  const go: Record<Need['kind'], () => void> = {
    invites: () => s.openActivity(true),
    offered: () => jobs('list'),
    review: () => jobs('list'),
    decide: onDecide,
    tasks: () => jobs('plan'),
    bills: () => { focusBills(); s.setTab('bank'); },
    arcade: () => s.openArcade({ view: 'hub' }),
  };
  const needText = (n: Need) => {
    switch (n.kind) {
      case 'tasks': return plural(n.late ? t.today.tasksLate : t.today.tasks, n.n);
      case 'bills': return plural(n.late ? t.today.billsLate : t.today.bills, n.n);
      default: return plural(t.today[n.kind], n.n);
    }
  };
  const label = (i: CalItem) => (i.kind === 'event' ? i.event.title : i.kind === 'mission' ? i.mission.title : i.kind === 'anniversary' ? plural(t.calendar.together, i.years) : '');
  const time = (i: CalItem) => (i.kind === 'event' || i.kind === 'mission') && i.time ? fmtClock(i.time) : '';
  const openItem = (i: CalItem) => (i.kind === 'mission' ? s.openMission(i.mission.id) : (focusCalendar(today), s.setTab('jobs')));
  const dailiesLeft = plan.dailies.total - plan.dailies.done;
  const goal = plan.future;
  const left = goal?.goal.target_day ? daysBetween(today, goal.goal.target_day) : null;

  return (
    <div className="today-plan rise">
      {plan.needs.length > 0 && (
        <section className="card today-needs" aria-label={t.today.needs}>
          <div className="hud today-head"><Icon name="bell" size={14} /> {t.today.needs}</div>
          {plan.needs.map((n) => (
            <button key={n.kind} className={`today-row need-${n.kind} ${n.late ? 'late' : ''}`} onClick={go[n.kind]}>
              <span className="today-ico"><Icon name={NEED_ICON[n.kind]} size={16} /></span>
              <span className="grow today-text">{needText(n)}</span>
              {n.late && <span className="hud today-late">{t.today.late}</span>}
              <Icon name="chevron" size={16} />
            </button>
          ))}
        </section>
      )}

      <section className="card today-day" aria-label={t.today.title}>
        <div className="hud today-head dim">{capFirst(fmtDate(today, { weekday: 'long', day: 'numeric', month: 'long' }))}</div>
        {plan.today.length === 0 ? (
          <div className="row today-free">
            <span className="grow dim">{t.today.free}</span>
            <button className="btn sm ghost" onClick={() => s.openComposer()}><Icon name="plus" size={14} /> {t.today.plan}</button>
          </div>
        ) : plan.today.map((i, n) => (
          <button key={n} className={`today-row item-${i.kind}`} onClick={() => openItem(i)}>
            <span className="today-time hud">{time(i) || <Icon name={i.kind === 'anniversary' ? 'heart' : 'calendar'} size={15} />}</span>
            <span className="grow today-text ellipsis">{label(i)}</span>
            {i.kind === 'mission' && <span className="hud dim today-tag">{t.today.deadline}</span>}
          </button>
        ))}
        <button className="today-row today-dailies" onClick={() => { localStorage.setItem('vv-stats-view', 'stats'); s.setTab('progress'); }}>
          <span className="today-time"><Icon name="zap" size={15} /></span>
          <span className="grow today-text dim">{dailiesLeft > 0 ? fill(t.today.dailies, { done: plan.dailies.done, total: plan.dailies.total }) : t.today.dailiesDone}</span>
          <Icon name="chevron" size={16} />
        </button>
        {plan.soon && (
          <button className="today-row today-next" onClick={() => { focusCalendar(plan.soon!.day); s.setTab('jobs'); }}>
            <span className="today-time"><Icon name="calendar" size={15} /></span>
            <span className="grow" style={{ minWidth: 0 }}>
              <span className="hud dim today-sub ellipsis">{fill(t.today.next, { when: whenLabel(plan.soon.day, plan.soon.item.kind === 'event' ? plan.soon.item.time : null) })}</span>
              <span className="today-text ellipsis">{label(plan.soon.item)}</span>
            </span>
            <Icon name="chevron" size={16} />
          </button>
        )}
      </section>

      {goal && (
        <button className="card today-goal" onClick={() => { localStorage.setItem('vv-stats-view', 'future'); s.setTab('progress'); }}>
          <div className="row" style={{ gap: 8 }}>
            <Icon name={goal.goal.icon} size={18} />
            <span className="grow ellipsis today-text">{goal.goal.title}</span>
            <span className="hud today-pct">{goal.pct}%</span>
          </div>
          <XpBar progress={goal.pct / 100} height={6} />
          <div className="hud dim today-sub">{left != null && left >= 0 ? `${t.today.goal} · ${plural(t.today.daysLeft, left)}` : t.today.goal}</div>
        </button>
      )}
    </div>
  );
}
