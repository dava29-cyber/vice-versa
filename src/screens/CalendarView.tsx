import { useEffect, useMemo, useState } from 'react';
import { ShareToChat } from '../components/ShareToChat';
import { useStore } from '../store';
import { backend } from '../backend';
import { Sheet } from '../components/Sheet';
import { Icon } from '../components/Icon';
import { confirmAsk } from '../components/Confirm';
import { CAT } from '../game/categories';
import { itemsByDay, localDay, missionPreset, monthWeeks, whenLabel, type CalItem } from '../game/calendar';
import type { CalEvent, Task } from '../game/types';
import { TaskSheet } from './PlanView';
import { InviteAnswer } from './ActivitySheet';
import { formatMoney } from '../game/money';
import { fill, plural, useT } from '../i18n';
import { fmtClock, fmtMonthYear, fmtWeekdays } from '../i18n/format';
import { CAL_FOCUS, focusCalendar } from '../lib/calendarFocus';
import { EmptyState } from '../components/ui';

const FOCUS = CAL_FOCUS;
export const today = () => localDay(new Date().toISOString());

const shiftMonth = (month: string, by: number) => {
  const [y, m] = month.split('-').map(Number);
  const d = new Date(y, m - 1 + by, 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
};
const monthTitle = (month: string) => fmtMonthYear(`${month}-01`);

export { focusCalendar };

type Editing = { day: string; event?: CalEvent } | null;

/** Open the Bank on its Bills tab (a bill in the calendar). */
export function focusBills() { sessionStorage.setItem('vv-bank-focus', 'bills'); }

export function CalendarView() {
  const t = useT();
  const { world, openMission, setTab } = useStore();
  const [task, setTask] = useState<Task | null>(null);
  const [selected, setSelected] = useState(() => {
    const f = sessionStorage.getItem(FOCUS);
    return f && /^\d{4}-\d\d-\d\d$/.test(f) ? f : today();
  });
  useEffect(() => sessionStorage.removeItem(FOCUS), []); // read once, then forget (not in the initializer: it may run twice)
  const [month, setMonth] = useState(selected.slice(0, 7));
  const [editing, setEditing] = useState<Editing>(null);
  const byDay = useMemo(() => (world ? itemsByDay(world, month) : {}), [world, month]);
  if (!world) return null;
  const now = today();
  const items = byDay[selected] ?? itemsByDay(world, selected.slice(0, 7))[selected] ?? [];

  const pick = (day: string) => { setSelected(day); if (day.slice(0, 7) !== month) setMonth(day.slice(0, 7)); };
  const go = (by: number) => { const m = shiftMonth(month, by); setMonth(m); setSelected(m === now.slice(0, 7) ? now : `${m}-01`); };

  return (
    <div className="calendar">
      <div className="cal-head">
        <button className="icon-btn" aria-label={t.calendar.prevMonth} onClick={() => go(-1)}><Icon name="chevron" style={{ transform: 'rotate(180deg)' }} /></button>
        <div className="display cal-month">{monthTitle(month)}</div>
        <button className="icon-btn" aria-label={t.calendar.nextMonth} onClick={() => go(1)}><Icon name="chevron" /></button>
      </div>
      <div className="cal-grid" role="grid" aria-label={monthTitle(month)}>
        {fmtWeekdays().map((w) => <div key={w} className="cal-wd hud">{w}</div>)}
        {monthWeeks(month).flat().map((day) => {
          const its = byDay[day] ?? [];
          const ann = its.some((i) => i.kind === 'anniversary');
          const dots = its.filter((i) => i.kind !== 'anniversary').slice(0, 3);
          return (
            <button key={day} data-day={day} aria-label={`${whenLabel(day, null)}${its.length ? `, ${fill(t.calendar.planned, { n: its.length })}` : ''}`} aria-pressed={day === selected}
              className={`cal-day ${day.slice(0, 7) !== month ? 'out' : ''} ${day === now ? 'today' : ''} ${day === selected ? 'sel' : ''}`}
              onClick={() => pick(day)}>
              <span className="cal-num">{Number(day.slice(8))}</span>
              <span className="cal-dots">
                {ann && <Icon name="star" size={10} className="cal-star" />}
                {dots.map((i, k) => <i key={k} style={{ background: i.kind === 'mission' ? CAT[i.mission.category]?.color : undefined }} className={i.kind === 'event' ? 'ev' : i.kind === 'task' ? 'todo' : i.kind === 'bill' ? 'bill' : ''} />)}
              </span>
            </button>
          );
        })}
      </div>

      <div className="cal-day-head">
        <div className="section-title" style={{ margin: 0 }}>{selected === now ? `${t.calendar.today} · ${whenLabel(selected, null)}` : whenLabel(selected, null)}</div>
        <button className="btn sm primary" onClick={() => setEditing({ day: selected })}><Icon name="plus" size={16} /> {t.common.add}</button>
      </div>
      <div className="col cal-list">
        {items.length === 0 && <EmptyState icon="calendar" text={t.calendar.empty} className="compact" />}
        {items.map((it, k) => <Row key={k} it={it} onOpen={() => {
          if (it.kind === 'event') setEditing({ day: selected, event: it.event });
          else if (it.kind === 'mission') openMission(it.mission.id);
          else if (it.kind === 'task') setTask(it.task);
          else if (it.kind === 'bill') { focusBills(); setTab('bank'); }
        }} />)}
      </div>
      {editing && <EventSheet day={editing.day} event={editing.event} onClose={() => setEditing(null)} />}
      {task && <TaskSheet task={task} onClose={() => setTask(null)} />}
    </div>
  );
}

function InviteChip({ ev, name }: { ev: CalEvent; name: string }) {
  const t = useT();
  if (!ev.invite) return null;
  const text = ev.invite === 'pending' ? t.calendar.invitePending : ev.invite === 'yes' ? t.calendar.inviteSaidYes : t.calendar.inviteSaidNo;
  return <div className={`invite-chip hud ${ev.invite}`}>{fill(text, { name })}</div>;
}

function Row({ it, onOpen }: { it: CalItem; onOpen: () => void }) {
  const t = useT();
  const { world, me } = useStore();
  if (it.kind === 'anniversary') {
    return (
      <div className="card cal-row ann">
        <span className="cal-time hud"><Icon name="star" size={16} /></span>
        <div className="grow"><div style={{ fontWeight: 600 }}>{plural(t.calendar.together, it.years)}</div><div className="dim" style={{ fontSize: 14 }}>{t.calendar.anniversary}</div></div>
      </div>
    );
  }
  if (it.kind === 'mission') {
    const c = CAT[it.mission.category];
    return (
      <button className="card cal-row" style={{ ['--c' as string]: c?.color }} onClick={onOpen}>
        <span className="cal-time hud">{fmtClock(it.time)}</span>
        <div className="grow" style={{ minWidth: 0 }}><div className="ellipsis" style={{ fontWeight: 600 }}>{it.mission.title}</div><div className="dim" style={{ fontSize: 14 }}>{t.calendar.deadline}</div></div>
        <Icon name="chevron" />
      </button>
    );
  }
  if (it.kind === 'task') {
    const x = it.task;
    const sub = [x.repeat !== 'none' ? t.planner.repeats[x.repeat] : '', x.note].filter(Boolean).join(' · ');
    return (
      <button className="card cal-row todo" onClick={onOpen}>
        <span className="cal-time hud">{it.time ? fmtClock(it.time) : <Icon name={x.repeat === 'none' ? 'circle' : 'repeat'} size={16} />}</span>
        <div className="grow" style={{ minWidth: 0 }}><div className="ellipsis" style={{ fontWeight: 600 }}>{x.title}</div><div className="dim ellipsis" style={{ fontSize: 14 }}>{sub || t.planner.todo}</div></div>
        <Icon name="chevron" />
      </button>
    );
  }
  if (it.kind === 'bill') {
    const b = it.bill;
    return (
      <button className={`card cal-row bill ${b.kind}`} onClick={onOpen}>
        <span className="cal-time hud"><Icon name={b.kind === 'made' ? 'cash' : 'receipt'} size={16} /></span>
        <div className="grow" style={{ minWidth: 0 }}><div className="ellipsis" style={{ fontWeight: 600 }}>{b.name}</div><div className="dim" style={{ fontSize: 14 }}>{b.kind === 'made' ? t.planner.income : t.planner.bill} · ≈{formatMoney(b.amount)}</div></div>
        <Icon name="chevron" />
      </button>
    );
  }
  const e = it.event;
  const place = e.place_id ? world?.places.find((p) => p.id === e.place_id) : undefined;
  const sub = [place?.name, e.yearly ? t.calendar.everyYear : '', e.note].filter(Boolean).join(' · ');
  const other = e.invitee ? world?.profiles.find((p) => p.id === (e.invitee === me?.id ? e.created_by : e.invitee))?.name ?? t.common.partner : '';
  return (
    <button className="card cal-row ev" onClick={onOpen} data-invite={e.invite ?? undefined}>
      <span className="cal-time hud">{e.at_time ? fmtClock(e.at_time) : t.calendar.allDay}</span>
      <div className="grow" style={{ minWidth: 0 }}><div className="ellipsis" style={{ fontWeight: 600 }}>{e.title}</div>{sub && <div className="dim ellipsis" style={{ fontSize: 14 }}>{sub}</div>}
        {e.invite && (e.invitee === me?.id
          ? <div className={`invite-chip hud ${e.invite}`}>{e.invite === 'pending' ? fill(t.calendar.inviteFrom, { name: other }) : e.invite === 'yes' ? t.activity.answeredYes : t.activity.answeredNo}</div>
          : <InviteChip ev={e} name={other} />)}</div>
      <Icon name="chevron" />
    </button>
  );
}

function EventSheet({ day: day0, event, onClose }: { day: string; event?: CalEvent; onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const world = s.world!;
  const [title, setTitle] = useState(event?.title ?? '');
  const [day, setDay] = useState(event?.day ?? day0);
  const [allDay, setAllDay] = useState(event ? !event.at_time : true);
  const [time, setTime] = useState(event?.at_time ?? '19:00');
  const [yearly, setYearly] = useState(event?.yearly ?? false);
  const [placeId, setPlaceId] = useState<string | null>(event?.place_id ?? null);
  const [note, setNote] = useState(event?.note ?? '');
  const [invite, setInvite] = useState(false);
  const [busy, setBusy] = useState(false);
  const partner = s.partner;
  const fields = { title: title.trim(), day, at_time: allDay ? null : time, yearly, place_id: placeId, note: note.trim() };
  const valid = fields.title.length > 0 && /^\d{4}-\d\d-\d\d$/.test(day) && (allDay || /^\d\d:\d\d$/.test(time));

  const save = async () => {
    if (!valid || busy) return;
    setBusy(true);
    const ok = await s.run(async () => {
      if (event) await backend.updateEvent(event.id, fields);
      else await backend.addEvent({ ...fields, invitee: invite && partner ? partner.id : null });
      return true;
    }, event ? t.calendar.saved : t.calendar.added);
    setBusy(false);
    if (!ok) return;
    // the partner hears about it from the server (their feed and a push)
    onClose();
  };
  const remove = async () => {
    if (!event || !(await confirmAsk({ title: fill(t.calendar.deleteTitle, { title: event.title }), body: t.calendar.deleteBody, ok: t.common.delete }))) return;
    await s.run(() => backend.deleteEvent(event.id), t.calendar.deleted);
    onClose();
  };
  const toMission = () => {
    if (!event) return;
    onClose();
    s.openComposer(missionPreset({ ...event, ...fields }, world.places));
  };
  const cancelInvite = async () => {
    if (!event) return;
    await s.run(async () => { await backend.cancelInvite(event.id); return true; });
  };
  // the live copy, so an answer that arrives while the sheet is open shows at once
  const live = event ? world.events.find((e) => e.id === event.id) ?? event : undefined;
  const inviteeName = live?.invitee ? world.profiles.find((p) => p.id === live.invitee)?.name ?? t.common.partner : '';

  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body event-sheet">
        <div className="display" style={{ fontSize: 28 }}>{event ? t.calendar.editPlan : t.calendar.newPlan}</div>
        <div className="col" style={{ marginTop: 12 }}>
          <div className="field"><label>{t.calendar.what}</label>
            <input className="input" maxLength={80} placeholder={t.calendar.titlePlaceholder} value={title} onChange={(e) => setTitle(e.target.value)} data-autofocus={event ? undefined : true} /></div>
          <div className="row" style={{ gap: 10, alignItems: 'flex-end' }}>
            <div className="field grow"><label>{t.calendar.day}</label><input className="input" type="date" value={day} onChange={(e) => setDay(e.target.value)} /></div>
            {!allDay && <div className="field" style={{ width: 130 }}><label>{t.calendar.time}</label><input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} /></div>}
          </div>
          <div className="toggle-row" onClick={() => setAllDay(!allDay)}>
            <div className="grow" style={{ fontWeight: 600 }}>{t.calendar.allDay}</div><span className={`toggle ${allDay ? 'on' : ''}`} />
          </div>
          <div className="toggle-row" onClick={() => setYearly(!yearly)}>
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.calendar.everyYear}</div><div className="dim" style={{ fontSize: 14 }}>{t.calendar.yearlyHint}</div></div><span className={`toggle ${yearly ? 'on' : ''}`} />
          </div>
          {world.places.length > 0 && (
            <div className="field"><label>{t.calendar.where}</label>
              <div className="chips">
                <button className={`chip ${placeId === null ? 'on' : ''}`} onClick={() => setPlaceId(null)}>{t.calendar.nowhere}</button>
                {world.places.map((p) => <button key={p.id} className={`chip ${placeId === p.id ? 'on' : ''}`} onClick={() => setPlaceId(p.id)}><Icon name="pin" size={14} /> {p.name}</button>)}
              </div>
            </div>
          )}
          <div className="field"><label>{t.calendar.note}</label>
            <textarea className="input" rows={2} maxLength={300} placeholder={t.common.optional} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          {!event && partner && (
            <div className="toggle-row invite-toggle" onClick={() => setInvite(!invite)}>
              <div className="grow"><div style={{ fontWeight: 600 }}>{fill(t.calendar.invite, { name: partner.name })}</div><div className="dim" style={{ fontSize: 14 }}>{fill(t.calendar.inviteHint, { name: partner.name })}</div></div><span className={`toggle ${invite ? 'on' : ''}`} />
            </div>
          )}
          {live?.invite && live.invitee === s.me?.id && (
            <div className="card invite-box">
              <div style={{ fontWeight: 600 }}>{fill(t.calendar.inviteFrom, { name: world.profiles.find((p) => p.id === live.created_by)?.name ?? t.common.partner })}</div>
              <InviteAnswer eventId={live.id} />
            </div>
          )}
          {live?.invite && live.invitee !== s.me?.id && (
            <div className={`card invite-box ${live.invite}`}>
              <InviteChip ev={live} name={inviteeName} />
              {live.invite !== 'pending' && live.invite_note && <div className="dim invite-note" style={{ fontSize: 14, fontStyle: 'italic' }}>{live.invite_note}</div>}
              {live.invite === 'pending' && live.created_by === s.me?.id && (
                <button className="btn sm ghost invite-cancel" onClick={() => void cancelInvite()}>{t.calendar.inviteCancel}</button>
              )}
            </div>
          )}
          <button className="btn primary block" disabled={!valid || busy} onClick={() => void save()}>{event ? t.common.save : t.calendar.addToCalendar}</button>
          {event && (
            <div className="row" style={{ gap: 10 }}>
              <button className="btn ghost grow" onClick={toMission}><Icon name="target" size={16} /> {t.calendar.makeMission}</button>
              <ShareToChat type="plan" id={event.id} title={event.title} className="lg" />
              <button className="btn ghost" aria-label={t.common.delete} onClick={() => void remove()}><Icon name="trash" size={18} /></button>
            </div>
          )}
        </div>
      </div>
    </Sheet>
  );
}

