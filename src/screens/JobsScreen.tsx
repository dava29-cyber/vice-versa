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
import { EmptyState, GameCash, ScreenHeader } from '../components/ui';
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

  const mineEmpty = groups.review.length + groups.incoming.length + groups.active.length === 0;
  return (
    <div className="screen jobs">
      <ScreenHeader title={t.jobs.title} actions={<><ChatButton /><Bell /></>} />
      <div className="seg view-switch" role="tablist">
        {JOBS_VIEWS.map((v) => (
          <button key={v} role="tab" aria-selected={view === v} className={`seg-btn hud ${view === v ? 'on' : ''}`} onClick={() => pickView(v)}><Icon name={VIEW_ICON[v]} size={16} /> {t.jobs[v]}</button>
        ))}
      </div>
      {view === 'calendar' ? <CalendarView /> : view === 'plan' ? <PlanView onOpenDay={(day) => { focusCalendar(day); setView('calendar'); }} /> : <>
      <div className="chips jobs-filter">
        {(['mine', 'sent', 'history'] as Filter[]).map((f) => (
          <button key={f} aria-pressed={filter === f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>
            {t.jobs[f]} <span className="chip-count">{counts[f]}</span>
          </button>
        ))}
      </div>

      {filter === 'mine' && (mineEmpty
        ? <EmptyState icon="jobs" text={t.jobs.emptyActive} action={<button className="btn sm primary" onClick={() => openComposer()}><Icon name="plus" size={16} /> {t.nav.newMission}</button>} />
        : <>
          {groups.review.length > 0 && <><div className="section-title">{t.jobs.needsSignoff}</div><div className="col job-list">{groups.review.map(card)}</div></>}
          {groups.incoming.length > 0 && <><div className="section-title">{t.jobs.incoming}</div><div className="col job-list">{groups.incoming.map(card)}</div></>}
          {groups.active.length > 0 && <><div className="section-title">{t.jobs.active}</div><div className="col job-list">{groups.active.map(card)}</div></>}
        </>
      )}
      {filter === 'sent' && (groups.sent.length
        ? <><div className="section-title">{t.jobs.waiting}</div><div className="col job-list">{groups.sent.map(card)}</div></>
        : <EmptyState icon="send" text={t.jobs.emptySent} action={<button className="btn sm primary" onClick={() => openComposer()}><Icon name="plus" size={16} /> {t.nav.newMission}</button>} />)}
      {filter === 'history' && (groups.history.length
        ? <><div className="section-title">{t.jobs.log}</div><div className="col job-list">{groups.history.map(card)}</div></>
        : <EmptyState icon="clock" text={t.jobs.emptyHistory} />)}
      </>}
    </div>
  );
}

export function JobCard({ m, uid, now, onClick }: { m: Mission; uid: string; now: number; onClick: () => void }) {
  const t = useT();
  const c = CAT[m.category];
  const locked = isLocked(m, uid, now);
  const done = m.objectives.filter((o) => o.done).length;
  const closed = !['offered', 'active', 'review'].includes(m.status);
  const status = t.jobs.status[m.status as keyof typeof t.jobs.status] ?? m.status;
  return (
    <button className={`job-row card ${closed ? 'closed' : ''} st-${m.status}`} style={{ ['--c' as string]: c.color }} onClick={onClick}>
      {closed && m.proof_path
        ? <Photo path={m.proof_path} className="job-row-ico job-thumb" />
        : <span className="job-row-ico"><Icon name={locked ? 'lock' : c.icon} size={22} /></span>}
      <span className="job-main">
        <span className="job-top">
          <span className="job-kicker hud">
            <span className={`status-tag hud st-${m.status}`}>{status}</span>
            {m.is_secret && <span className="status-tag hud">{t.jobs.secret}</span>}
            <span className="job-cat">{m.assignee === null ? t.jobs.coop : c.label}</span>
          </span>
          {!closed && <Stars n={wantedStars(m, now)} size={11} label={t.jobs.urgency} />}
        </span>
        <span className="job-title display">{locked ? t.jobs.classified : m.title}</span>
        <span className="job-bottom">
          <span className="job-meta hud">
            {!closed && <span className="job-meta-item"><Icon name="clock" size={13} /> {timeLeftLabel(m.deadline, now)}</span>}
            {m.objectives.length > 0 && !locked && <span className="job-meta-item"><Icon name="check" size={13} /> {done}/{m.objectives.length}</span>}
            {m.place_name && !locked && <span className="job-meta-item job-place"><Icon name="pin" size={13} /> <span className="job-place-name">{m.place_name}</span></span>}
          </span>
          <span className="job-reward">
            <span className="job-xp hud">+{m.xp_reward} XP</span>
            <GameCash n={m.cash_reward} sign="+" className="job-cash" />
          </span>
        </span>
      </span>
    </button>
  );
}
