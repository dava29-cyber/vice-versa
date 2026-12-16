// The couple's plan: the week at a glance, to-dos and chores, and shopping lists. Appointments stay calendar
// events; a to-do can become a mission and then follows it. Nothing here gives or takes XP.
import { useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { backend } from '../backend';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { askText, confirmAsk } from '../components/Confirm';
import { useBusy } from '../lib/useBusy';
import { sfx } from '../lib/sound';
import { fill, plural, pushText, tr, useT } from '../i18n';
import { capFirst, fmtClock, fmtDate } from '../i18n/format';
import { CAT } from '../game/categories';
import { addDays, daysBetween } from '../game/finance';
import type { CalItem } from '../game/calendar';
import { TODO_FILTERS, listItems, taskState, todoGroups, weekDays, weekStart, type TodoFilter } from '../game/planner';
import { dayKey } from '../game/stats';
import { LIST_KINDS, REPEATS, type ListKind, type Repeat, type Task, type World } from '../game/types';
import { dueLabel, shortDay } from './bank/common';

const LIST_ICON: Record<ListKind, string> = { grocery: 'cart', shopping: 'bag', other: 'list' };

export function PlanView({ onOpenDay }: { onOpenDay: (day: string) => void }) {
  const t = useT();
  const { world, session } = useStore();
  const [editing, setEditing] = useState<Task | 'new' | null>(null);
  const [openList, setOpenList] = useState<string | null>(null);
  const [newList, setNewList] = useState(false);
  const [filter, setFilter] = useState<TodoFilter>('all');
  const uid = session?.userId ?? '';
  const today = dayKey(Date.now());
  const groups = useMemo(() => (world ? todoGroups(world, today, filter, uid) : null), [world, today, filter, uid]);
  if (!world || !groups) return null;
  const partner = world.profiles.find((p) => p.id !== uid) ?? null;
  const lists = world.lists.filter((l) => !l.archived);
  const open = groups.late.length + groups.today.length + groups.soon.length + groups.someday.length;
  const filterLabel = (f: TodoFilter) => (f === 'partner' ? partner?.name ?? '' : t.planner.filters[f as Exclude<TodoFilter, 'partner'>]);
  const row = (x: Task) => <TodoRow key={x.id} task={x} world={world} uid={uid} today={today} onOpen={() => setEditing(x)} />;
  const group = (title: string, xs: Task[], cls = '') => xs.length > 0 && (
    <div className={`todo-group ${cls}`}>
      <div className="hud todo-group-title">{title} <span className="seg-count">{xs.length}</span></div>
      <div className="col" style={{ gap: 8 }}>{xs.map(row)}</div>
    </div>
  );

  return (
    <div className="plan">
      <Week world={world} today={today} onOpenDay={onOpenDay} />

      <div className="section-title row" style={{ justifyContent: 'space-between' }}>
        <span>{t.planner.todos}</span>
        <button className="btn sm primary" onClick={() => setEditing('new')}><Icon name="plus" size={15} /> {t.planner.newTodo}</button>
      </div>
      <div className="chips todo-filters" role="radiogroup" aria-label={t.planner.filtersAria}>
        {TODO_FILTERS.filter((f) => f !== 'partner' || partner).map((f) => (
          <button key={f} role="radio" aria-checked={filter === f} className={`chip ${filter === f ? 'on' : ''}`} onClick={() => setFilter(f)}>{filterLabel(f)}</button>
        ))}
      </div>
      {open === 0 && <div className="card empty-card dim">{filter === 'all' ? t.planner.empty : t.planner.emptyFilter}</div>}
      {group(t.planner.late, groups.late, 'late')}
      {group(t.planner.today, groups.today)}
      {group(t.planner.soon, groups.soon)}
      {group(t.planner.someday, groups.someday)}
      {groups.done.length > 0 && (
        <details className="done-goals">
          <summary className="hud dim">{t.planner.doneRecently} · {groups.done.length}</summary>
          <div className="col" style={{ gap: 8, marginTop: 8 }}>{groups.done.map(row)}</div>
        </details>
      )}

      <div className="section-title row" style={{ justifyContent: 'space-between' }}>
        <span>{t.planner.lists}</span>
        <button className="btn sm ghost" onClick={() => setNewList(true)}><Icon name="plus" size={15} /> {t.planner.newList}</button>
      </div>
      <div className="list-grid">
        {lists.map((l) => {
          const { open: left, done } = listItems(world, l.id);
          return (
            <button key={l.id} className={`card list-card k-${l.kind}`} onClick={() => setOpenList(l.id)}>
              <Icon name={LIST_ICON[l.kind]} size={20} />
              <div className="display ellipsis list-card-title">{l.title}</div>
              <div className="hud dim" style={{ fontSize: 12 }}>
                {left.length ? plural(t.planner.toGet, left.length) : done.length ? t.planner.allGot : t.planner.noItems}
              </div>
            </button>
          );
        })}
      </div>

      {editing && <TaskSheet task={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />}
      {openList && <ListSheet listId={openList} onClose={() => setOpenList(null)} />}
      {newList && <NewListSheet onClose={() => setNewList(false)} onCreated={(id) => { setNewList(false); setOpenList(id); }} />}
    </div>
  );
}

/** The week, Monday to Sunday: to-dos, plans, mission deadlines and bills. A day opens in the calendar. */
function Week({ world, today, onOpenDay }: { world: World; today: string; onOpenDay: (day: string) => void }) {
  const t = useT();
  const [start, setStart] = useState(() => weekStart(today));
  const days = useMemo(() => weekDays(world, start), [world, start]);
  const thisWeek = weekStart(today);
  return (
    <div className="week card">
      <div className="week-head">
        <button className="icon-btn" aria-label={t.planner.prevWeek} onClick={() => setStart(addDays(start, -7))}><Icon name="chevron" style={{ transform: 'rotate(180deg)' }} /></button>
        <div className="grow center">
          <div className="display week-title">{start === thisWeek ? t.planner.week : `${shortDay(start)} – ${shortDay(addDays(start, 6))}`}</div>
          {start !== thisWeek && <button className="hud week-back" onClick={() => setStart(thisWeek)}>{t.planner.backToday}</button>}
        </div>
        <button className="icon-btn" aria-label={t.planner.nextWeek} onClick={() => setStart(addDays(start, 7))}><Icon name="chevron" /></button>
      </div>
      <div className="week-days">
        {days.map(({ day, items }) => {
          const label = capFirst(fmtDate(day, { weekday: 'short' }));
          return (
            <button key={day} data-day={day} className={`week-day ${day === today ? 'today' : ''} ${day < today ? 'past' : ''}`}
              aria-label={fill(t.planner.openDay, { day: `${label} ${shortDay(day)}` })} onClick={() => onOpenDay(day)}>
              <span className="week-date"><span className="hud">{label}</span><b>{Number(day.slice(8))}</b></span>
              <span className="week-items">
                {items.length === 0 && <span className="dim week-free">{t.planner.free}</span>}
                {items.slice(0, 3).map((it, k) => <WeekChip key={k} it={it} />)}
                {items.length > 3 && <span className="hud dim week-more">{fill(t.planner.more, { n: items.length - 3 })}</span>}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function WeekChip({ it }: { it: CalItem }) {
  const t = useT();
  if (it.kind === 'anniversary') return <span className="week-chip k-ann"><Icon name="star" size={12} /> {plural(t.calendar.together, it.years)}</span>;
  if (it.kind === 'mission') {
    const c = CAT[it.mission.category];
    return <span className="week-chip k-mission" style={{ ['--c' as string]: c?.color }}><Icon name={c?.icon ?? 'target'} size={12} /> {it.mission.title}</span>;
  }
  if (it.kind === 'bill') return <span className={`week-chip k-bill ${it.bill.kind}`}><Icon name={it.bill.kind === 'made' ? 'cash' : 'receipt'} size={12} /> {it.bill.name}</span>;
  if (it.kind === 'task') return <span className="week-chip k-task"><Icon name={it.task.repeat === 'none' ? 'circle' : 'repeat'} size={12} /> {it.task.title}</span>;
  return <span className="week-chip k-event"><Icon name="calendar" size={12} /> {it.event.title}</span>;
}

/** Either of us · Me · Aislinn */
function whoLabel(assignee: string | null, world: World, uid: string): string {
  const t = tr();
  if (assignee == null) return t.planner.anyone;
  if (assignee === uid) return t.planner.me;
  return world.profiles.find((p) => p.id === assignee)?.name ?? t.common.partner;
}

export function TodoRow({ task, world, uid, today, onOpen, inGoal }: { task: Task; world: World; uid: string; today: string; onOpen: () => void; inGoal?: boolean }) {
  const t = useT();
  const s = useStore();
  const [busy, guard] = useBusy();
  const state = taskState(task, world.missions);
  const mission = task.mission_id ? world.missions.find((m) => m.id === task.mission_id) : undefined;
  const name = (id: string | null) => world.profiles.find((p) => p.id === id)?.name ?? t.common.partner;
  const sub: string[] = [];
  const goal = !inGoal && task.goal_id ? world.futures.find((g) => g.id === task.goal_id) : undefined;
  if (goal) sub.push(fill(t.future.forGoal, { title: goal.title }));
  if (state === 'mission' && mission) sub.push(t.planner.linked);
  if (task.due_day && state !== 'done') {
    sub.push(task.due_day < today
      ? plural(t.planner.dueLate, daysBetween(task.due_day, today))
      : dueLabel(task.due_day, today) + (task.at_time ? `, ${fmtClock(task.at_time)}` : ''));
  }
  if (task.repeat !== 'none') sub.push(t.planner.repeats[task.repeat]);
  if (state === 'done' && task.done_by) sub.push(fill(t.planner.doneBy, { name: task.done_by === uid ? t.planner.me : name(task.done_by) }));
  else if (task.last_done_by && task.last_done_on) sub.push(fill(t.planner.lastDone, { name: task.last_done_by === uid ? t.planner.me : name(task.last_done_by), when: shortDay(task.last_done_on) }));

  const toggle = () => guard(async () => {
    if (state === 'mission' && mission) { s.openMission(mission.id); return; }
    if (state === 'done') {
      if (task.done_at) await s.run(async () => { await backend.updateTask(task.id, { done_at: null }); return true; });
      return;
    }
    if (task.repeat !== 'none' && task.due_day) {
      const next = await s.run(() => backend.completeTask(task.id, task.due_day!, today));
      if (next) { sfx.tap(); s.toast(fill(t.planner.nextTime, { when: dueLabel(next, today) }), 'good'); }
      return;
    }
    const ok = await s.run(async () => { await backend.updateTask(task.id, { done_at: new Date().toISOString() }); return true; });
    if (ok) sfx.tap();
  });

  const doneViaMission = state === 'done' && !task.done_at;
  return (
    <div className={`todo-row card st-${state} ${state === 'open' && task.due_day && task.due_day < today ? 'late' : ''}`}>
      <button className="todo-check" role={state === 'mission' ? undefined : 'checkbox'} aria-checked={state === 'mission' ? undefined : state === 'done'}
        aria-label={state === 'mission' ? t.planner.openMission : fill(state === 'done' ? t.planner.untick : t.planner.tick, { title: task.title })}
        disabled={busy || doneViaMission} onClick={toggle}>
        {state === 'done' ? <Icon name="check" size={16} /> : state === 'mission' ? <Icon name="target" size={15} /> : null}
      </button>
      <button className="todo-body" onClick={onOpen}>
        <div className="todo-title">{task.title}</div>
        {sub.length > 0 && <div className="todo-sub dim">{sub.join(' · ')}</div>}
      </button>
      <span className={`who-tag ${task.assignee == null ? 'both' : task.assignee === uid ? 'mine' : 'theirs'}`}>{whoLabel(task.assignee, world, uid)}</span>
    </div>
  );
}

/** Add or change a to-do: who takes care of it, when, how often, a reminder; or make it a mission. */
/** `onClose(true)` means the sheet handed over to another screen (the composer or a mission), so don't go back. */
export function TaskSheet({ task, onClose, day: day0, goalId }: { task: Task | null; onClose: (left?: boolean) => void; day?: string; goalId?: string }) {
  const t = useT();
  const s = useStore();
  const world = s.world!;
  const uid = s.session?.userId ?? '';
  const partner = world.profiles.find((p) => p.id !== uid) ?? null;
  const today = dayKey(Date.now());
  const [title, setTitle] = useState(task?.title ?? '');
  const [note, setNote] = useState(task?.note ?? '');
  const [who, setWho] = useState<string | null>(task ? task.assignee : null);
  const [day, setDay] = useState(task?.due_day ?? day0 ?? '');
  const [time, setTime] = useState(task?.at_time ?? '');
  const [repeat, setRepeat] = useState<Repeat>(task?.repeat ?? 'none');
  const [remind, setRemind] = useState(task?.remind ?? false);
  const [goal, setGoal] = useState<string | null>(task ? task.goal_id ?? null : goalId ?? null);
  const [busy, guard] = useBusy();
  const state = task ? taskState(task, world.missions) : 'open';
  // a step can move between open goals; one that's achieved keeps its own
  const goals = world.futures.filter((g) => !g.done_at || g.id === goal);
  const fields = {
    title: title.trim(), note: note.trim(), assignee: who, due_day: day || null, at_time: day && time ? time : null,
    repeat: day ? repeat : ('none' as Repeat), remind: !!day && remind,
    ...(goal || task?.goal_id ? { goal_id: goal } : {}),
  };
  const valid = fields.title.length > 0 && fields.title.length <= 80 && fields.note.length <= 300;
  const pickRepeat = (r: Repeat) => { setRepeat(r); if (r !== 'none' && !day) setDay(today); };

  const save = () => guard(async () => {
    if (!valid) return;
    const ok = await s.run(async () => {
      if (task) await backend.updateTask(task.id, fields);
      else await backend.addTask({ ...fields, list_id: null });
      return true;
    }, task ? t.planner.saved : t.planner.added);
    if (!ok) return;
    // a new to-do for the partner tells them
    if (!task && fields.assignee && fields.assignee !== uid) {
      const me = world.profiles.find((p) => p.id === uid);
      s.notify(fields.assignee, (d) => pushText(d.push.todoAdded, { name: me?.name ?? d.common.partner, title: fields.title }), '/?tab=jobs&plan', 'todo');
    }
    onClose();
  });
  const remove = () => guard(async () => {
    if (!task || !(await confirmAsk({ title: fill(t.planner.deleteTitle, { title: task.title }), body: t.planner.deleteBody, ok: t.common.delete }))) return;
    const ok = await s.run(async () => { await backend.deleteTasks([task.id]); return true; }, t.planner.deleted);
    if (ok) onClose();
  });
  const makeMission = () => {
    if (!task || !valid) return;
    const when = fields.due_day ? new Date(`${fields.due_day}T${fields.at_time ?? '21:00'}`) : null;
    s.openComposer({
      title: fields.title.slice(0, 60),
      ...(fields.note ? { briefing: fields.note } : {}),
      ...(when && when.getTime() > Date.now() ? { deadline: when.toISOString() } : {}),
      category: 'errand',
      assignee: partner && fields.assignee === partner.id ? partner.id : null,
    }, task.id);
    onClose(true);
  };

  const whoOpts: [string | null, string][] = [[null, t.planner.anyone], [uid, t.planner.me]];
  if (partner) whoOpts.push([partner.id, partner.name]);
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body task-sheet">
        <div className="display" style={{ fontSize: 28 }}>{task ? t.planner.editTodo : t.planner.newTodo}</div>
        <div className="field" style={{ marginTop: 10 }}><label>{t.planner.what}</label>
          <input className="input" data-autofocus maxLength={80} placeholder={t.planner.whatPh} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field"><label>{t.planner.who}</label>
          <div className="seg" role="radiogroup" aria-label={t.planner.who}>
            {whoOpts.map(([v, label]) => (
              <button key={v ?? 'both'} role="radio" aria-checked={who === v} className={`seg-btn hud ${who === v ? 'on' : ''}`} onClick={() => setWho(v)}>{label}</button>
            ))}
          </div>
        </div>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field grow"><label>{t.planner.when}</label>
            <input className="input" type="date" aria-label={t.planner.when} value={day} onChange={(e) => setDay(e.target.value)} />
          </div>
          <div className="field grow"><label>{t.planner.time}</label>
            <input className="input" type="time" aria-label={t.planner.time} disabled={!day} value={day ? time : ''} onChange={(e) => setTime(e.target.value)} />
          </div>
        </div>
        {day && <button className="hud link-btn" onClick={() => { setDay(''); setTime(''); setRepeat('none'); setRemind(false); }}>{t.planner.noDate}</button>}
        <div className="field"><label>{t.planner.repeat}</label>
          <div className="seg repeat-seg" role="radiogroup" aria-label={t.planner.repeat}>
            {REPEATS.map((r) => <button key={r} role="radio" aria-checked={repeat === r && (r === 'none' || !!day)} className={`seg-btn hud ${(day ? repeat : 'none') === r ? 'on' : ''}`} onClick={() => pickRepeat(r)}>{t.planner.repeats[r]}</button>)}
          </div>
        </div>
        {day && (
          <button className="toggle-row" style={{ marginTop: 12, width: '100%', textAlign: 'left' }} role="switch" aria-checked={remind} onClick={() => setRemind(!remind)}>
            <Icon name="bell" />
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.planner.remind}</div><div className="dim" style={{ fontSize: 13 }}>{t.planner.remindHint}</div></div>
            <span className={`toggle ${remind ? 'on' : ''}`} />
          </button>
        )}
        <div className="field"><label>{t.planner.note}</label><input className="input" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} /></div>
        {goals.length > 0 && (
          <div className="field"><label htmlFor="task-goal">{t.future.partOf}</label>
            <select id="task-goal" className="input" value={goal ?? ''} onChange={(e) => setGoal(e.target.value || null)}>
              <option value="">{t.future.noGoal}</option>
              {goals.map((g) => <option key={g.id} value={g.id}>{g.title}</option>)}
            </select>
          </div>
        )}
        {task && state === 'open' && (
          <button className="card make-mission" onClick={makeMission} disabled={!valid}>
            <Icon name="target" />
            <div className="grow" style={{ textAlign: 'left' }}><div className="hud">{t.planner.makeMission}</div><div className="dim" style={{ fontSize: 13 }}>{t.planner.makeMissionHint}</div></div>
            <Icon name="chevron" />
          </button>
        )}
        {task && state === 'mission' && task.mission_id && (
          <button className="card make-mission" onClick={() => { s.openMission(task.mission_id!); onClose(true); }}>
            <Icon name="target" /><div className="grow hud" style={{ textAlign: 'left' }}>{t.planner.openMission}</div><Icon name="chevron" />
          </button>
        )}
        {task ? (
          <div className="sheet-actions">
            <button className="btn bad" disabled={busy} onClick={remove}><Icon name="trash" size={16} /> {t.common.delete}</button>
            <button className="btn grow primary" disabled={!valid || busy} onClick={save}>{t.bank.saveChanges}</button>
          </div>
        ) : (
          <button className="btn block primary" style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>{t.planner.add}</button>
        )}
      </div>
    </Sheet>
  );
}

/** A shopping list: add with one line, tick, clear what's ticked. Both phones see it change. */
function ListSheet({ listId, onClose }: { listId: string; onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const world = s.world!;
  const list = world.lists.find((l) => l.id === listId);
  const [text, setText] = useState('');
  const [busy, guard] = useBusy();
  const input = useRef<HTMLInputElement>(null);
  if (!list) return null;
  const { open, done } = listItems(world, list.id);
  const add = () => guard(async () => {
    const title = text.trim();
    if (!title) return;
    setText('');
    const ok = await s.run(() => backend.addTask({ list_id: list.id, title, note: '', assignee: null, due_day: null, at_time: null, repeat: 'none', remind: false }));
    if (!ok) setText(title);
    input.current?.focus({ preventScroll: true });
  });
  const tick = (x: Task) => guard(async () => {
    sfx.tap();
    await s.run(async () => { await backend.updateTask(x.id, { done_at: x.done_at ? null : new Date().toISOString() }); return true; });
  });
  const clear = () => guard(async () => { await s.run(async () => { await backend.deleteTasks(done.map((x) => x.id)); return true; }); });
  const rename = async () => {
    const name = await askText({ title: t.planner.renameList, ok: t.common.save, input: { label: t.planner.listTitle, placeholder: list.title, max: 40 } });
    if (name && name.trim()) await s.run(async () => { await backend.updateList(list.id, { title: name.trim() }); return true; });
  };
  const remove = () => guard(async () => {
    if (!(await confirmAsk({ title: fill(t.planner.deleteListTitle, { title: list.title }), body: t.planner.deleteListBody, ok: t.common.delete }))) return;
    const ok = await s.run(async () => { await backend.deleteList(list.id); return true; }, t.planner.deleted);
    if (ok) onClose();
  });
  const item = (x: Task) => (
    <button key={x.id} className={`list-item ${x.done_at ? 'got' : ''}`} role="checkbox" aria-checked={!!x.done_at} disabled={busy} onClick={() => tick(x)}>
      <span className="todo-check">{x.done_at && <Icon name="check" size={15} />}</span>
      <span className="grow">{x.title}</span>
    </button>
  );
  return (
    <Sheet onClose={onClose} tall>
      <div className="sheet-body list-sheet">
        <div className="row" style={{ alignItems: 'center' }}>
          <Icon name={LIST_ICON[list.kind]} size={22} />
          <div className="display grow ellipsis" style={{ fontSize: 28 }}>{list.title}</div>
          <button className="icon-btn" aria-label={t.planner.renameList} onClick={rename}><Icon name="edit" size={18} /></button>
        </div>
        <form className="row list-add" onSubmit={(e) => { e.preventDefault(); add(); }}>
          <input ref={input} className="input grow" data-autofocus maxLength={80} placeholder={t.planner.addItemPh} value={text} onChange={(e) => setText(e.target.value)} enterKeyHint="done" />
          <button className="btn primary" type="submit" disabled={!text.trim() || busy}><Icon name="plus" size={16} /> {t.planner.addItem}</button>
        </form>
        <div className="col list-items">
          {open.length === 0 && done.length === 0 && <div className="dim center" style={{ padding: 16 }}>{t.planner.noItems}</div>}
          {open.map(item)}
          {done.map(item)}
        </div>
        <div className="sheet-actions">
          <button className="btn bad" disabled={busy} onClick={remove}><Icon name="trash" size={16} /> {t.planner.deleteList}</button>
          {done.length > 0 && <button className="btn grow ghost" disabled={busy} onClick={clear}>{plural(t.planner.clearTicked, done.length)}</button>}
        </div>
      </div>
    </Sheet>
  );
}

function NewListSheet({ onClose, onCreated }: { onClose: () => void; onCreated: (id: string) => void }) {
  const t = useT();
  const s = useStore();
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<ListKind>('grocery');
  const [busy, guard] = useBusy();
  const valid = title.trim().length > 0 && title.trim().length <= 40;
  const save = () => guard(async () => {
    if (!valid) return;
    const id = await s.run(() => backend.addList({ title: title.trim(), kind }));
    if (id) onCreated(id);
  });
  return (
    <Sheet onClose={onClose}>
      <div className="sheet-body">
        <div className="display" style={{ fontSize: 28 }}>{t.planner.newList}</div>
        <div className="field" style={{ marginTop: 10 }}><label>{t.planner.listTitle}</label>
          <input className="input" data-autofocus maxLength={40} placeholder={t.planner.listTitlePh} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field"><label>{t.planner.listKind}</label>
          <div className="seg" role="radiogroup" aria-label={t.planner.listKind}>
            {LIST_KINDS.map((k) => <button key={k} role="radio" aria-checked={kind === k} className={`seg-btn hud ${kind === k ? 'on' : ''}`} onClick={() => setKind(k)}><Icon name={LIST_ICON[k]} size={15} /> {t.planner.listKinds[k]}</button>)}
          </div>
        </div>
        <button className="btn block primary" style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>{t.planner.saveList}</button>
      </div>
    </Sheet>
  );
}

