import { useMemo, useState } from 'react';
import { CalendarView, focusCalendar } from './CalendarView';
import { PlanView } from './PlanView';
import { useStore } from '../store';
import { CAT } from '../game/categories';
import { approverOf, isLocked, participantsOf } from '../game/missionFlow';
import { playerIds } from '../game/stats';
import { timeLeftLabel, wantedStars } from '../game/wanted';
import type { Mission } from '../game/types';
import { Icon } from '../components/Icon';
import { Stars } from '../components/Stars';
import { Photo } from '../components/Photo';
import { formatCash } from '../game/progression';
import { useT } from '../i18n';
import { Bell } from '../components/Bell';
import { ChatButton } from '../components/ChatButton';

type Filter = 'mine' | 'sent' | 'history';
type JobsView = 'list' | 'plan' | 'calendar';
const JOBS_VIEWS: JobsView[] = ['list', 'plan', 'calendar'];
const VIEW_ICON: Record<JobsView, string> = { list: 'jobs', plan: 'list', calendar: 'calendar' };

export function JobsScreen() {
  const t = useT();
  const { world, session, openMission, openComposer } = useStore();
  const [filter, setFilter] = useState<Filter>('mine');
  const [view, setView] = useState<JobsView>(() => {
    if (/[?&]calendar\b/.test(location.search)) return 'calendar';
    if (/[?&]plan\b/.test(location.search)) return 'plan';
    const saved = localStorage.getItem('vv-jobs-view') as JobsView | null;
    return saved && JOBS_VIEWS.includes(saved) ? saved : 'list';
  });
  const pickView = (v: JobsView) => { setView(v); localStorage.setItem('vv-jobs-view', v); };
  const uid = session?.userId ?? '';
  const now = Date.now();
  const ids = world ? playerIds(world) : [];

  const groups = useMemo(() => {
    const ms = world?.missions ?? [];
    const forMe = (m: Mission) => participantsOf(m, ids).includes(uid);
    const open = (m: Mission) => ['offered', 'active', 'review'].includes(m.status);
    return {
      review: ms.filter((m) => m.status === 'review' && approverOf(m, ids) === uid),
      incoming: ms.filter((m) => m.status === 'offered' && forMe(m) && m.created_by !== uid),
      active: ms.filter((m) => (m.status === 'active' || (m.status === 'review' && approverOf(m, ids) !== uid)) && forMe(m)),
      sent: ms.filter((m) => m.created_by === uid && open(m) && m.assignee !== null),
      history: ms.filter((m) => !open(m)).sort((a, b) => Date.parse(b.completed_at ?? b.updated_at) - Date.parse(a.completed_at ?? a.updated_at)),
    };
  }, [world, uid]); // eslint-disable-line react-hooks/exhaustive-deps

  const card = (m: Mission) => <JobCard key={m.id} m={m} uid={uid} now={now} onClick={() => openMission(m.id)} />;
  const counts = { mine: groups.review.length + groups.incoming.length + groups.active.length, sent: groups.sent.length, history: groups.history.length };

  return (
    <div className="screen">
      <div className="screen-header">
        <h1 className="display">{t.jobs.title}</h1>
        <div className="head-actions">
          <ChatButton />
          <Bell />
          <button className="btn sm primary" onClick={() => openComposer()}><Icon name="plus" size={16} /> {t.jobs.new}</button>
        </div>
      </div>
      <div className="seg view-switch" role="tablist">
        {JOBS_VIEWS.map((v) => (
          <button key={v} role="tab" aria-selected={view === v} className={`seg-btn hud ${view === v ? 'on' : ''}`} onClick={() => pickView(v)}><Icon name={VIEW_ICON[v]} size={16} /> {t.jobs[v]}</button>
        ))}
      </div>
      {view === 'calendar' ? <CalendarView /> : view === 'plan' ? <PlanView onOpenDay={(day) => { focusCalendar(day); setView('calendar'); }} /> : <>
      <div className="seg">
        {(['mine', 'sent', 'history'] as Filter[]).map((f) => (
          <button key={f} className={`seg-btn hud ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
            {t.jobs[f]} <span className="seg-count">{counts[f]}</span>
          </button>
        ))}
      </div>

      {filter === 'mine' && (
        <>
          {groups.review.length > 0 && <><div className="section-title">{t.jobs.needsSignoff}</div><div className="col">{groups.review.map(card)}</div></>}
          {groups.incoming.length > 0 && <><div className="section-title">{t.jobs.incoming}</div><div className="col">{groups.incoming.map(card)}</div></>}
          <div className="section-title">{t.jobs.active}</div>
          <div className="col">{groups.active.length ? groups.active.map(card) : <Empty text={t.jobs.emptyActive} />}</div>
        </>
      )}
      {filter === 'sent' && (
        <><div className="section-title">{t.jobs.waiting}</div>
          <div className="col">{groups.sent.length ? groups.sent.map(card) : <Empty text={t.jobs.emptySent} />}</div></>
      )}
      {filter === 'history' && (
        <><div className="section-title">{t.jobs.log}</div>
          <div className="col">{groups.history.length ? groups.history.map(card) : <Empty text={t.jobs.emptyHistory} />}</div></>
      )}
      </>}
    </div>
  );
}

function Empty({ text }: { text: string }) {
  return <div className="card center dim hud" style={{ padding: 28 }}>{text}</div>;
}

export function JobCard({ m, uid, now, onClick }: { m: Mission; uid: string; now: number; onClick: () => void }) {
  const t = useT();
  const c = CAT[m.category];
  const locked = isLocked(m, uid, now);
  const done = m.objectives.filter((o) => o.done).length;
  const closed = !['offered', 'active', 'review'].includes(m.status);
  return (
    <button className={`job-row card ${closed ? 'closed' : ''} st-${m.status}`} style={{ ['--c' as string]: c.color }} onClick={onClick}>
      <div className="job-row-stripe" />
      <div className="row" style={{ alignItems: 'flex-start' }}>
        <div className="job-row-ico"><Icon name={locked ? 'lock' : c.icon} size={22} /></div>
        <div className="grow">
          <div className="row" style={{ gap: 8, flexWrap: 'wrap', rowGap: 4 }}>
            <span className="hud" style={{ fontSize: 12, color: c.color }}>{m.assignee === null ? t.jobs.coop : c.label}</span>
            <span className={`status-tag hud st-${m.status}`}>{t.jobs.status[m.status as keyof typeof t.jobs.status] ?? m.status}</span>
            {m.is_secret && <span className="status-tag hud">{t.jobs.secret}</span>}
          </div>
          <div className="display ellipsis" style={{ fontSize: 24, margin: '4px 0 2px' }}>{locked ? t.jobs.classified : m.title}</div>
          <div className="row hud dim" style={{ fontSize: 13, gap: 10, flexWrap: 'wrap' }}>
            {!closed && <span><Icon name="clock" size={13} /> {timeLeftLabel(m.deadline, now)}</span>}
            {m.place_name && !locked && <span><Icon name="pin" size={13} /> {m.place_name}</span>}
            {m.objectives.length > 0 && !locked && <span><Icon name="check" size={13} /> {done}/{m.objectives.length}</span>}
            <span style={{ color: 'var(--gold)' }}>+{m.xp_reward} XP</span>
            <span className="cash">+{formatCash(m.cash_reward)}</span>
          </div>
        </div>
        {!closed ? <Stars n={wantedStars(m, now)} size={11} label={t.jobs.urgency} /> : m.proof_path ? <Photo path={m.proof_path} className="job-thumb" /> : null}
      </div>
    </button>
  );
}
