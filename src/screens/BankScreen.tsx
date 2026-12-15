import { useMemo, useState } from 'react';
import { useBusy } from '../lib/useBusy';
import { useStore } from '../store';
import { backend } from '../backend';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { confirmAsk } from '../components/Confirm';
import { Sheet } from '../components/Sheet';
import { XpBar } from '../components/XpBar';
import { dayKey } from '../game/stats';
import {
  MADE_CATEGORIES, SPENT_CATEGORIES, categoryLabel, dayTotals, formatMoney, formatMoneyCompact, loggedMonths, monthKey,
  monthLabel, monthSummary,
} from '../game/money';
import { accountChanges, accountLabel, latestByAccount, savingsChange, savingsHistory } from '../game/savings';
import type { MoneyEntry, MoneyKind, SavingsSnapshot, World } from '../game/types';

const shortDay = (d: string) => new Date(d + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', ...(d.slice(0, 4) !== String(new Date().getFullYear()) ? { year: 'numeric' } : {}) });
import { sfx } from '../lib/sound';

export const SAVED_COLOR = '#2fa8d0';
export const OVERSPENT_COLOR = '#ef6d6d';

function shiftDay(day: string, by: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + by, 12));
}

function prettyDay(day: string, today: string): string {
  if (day === today) return 'Today';
  if (day === shiftDay(today, -1)) return 'Yesterday';
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString('en-US', { weekday: 'long', month: 'short', day: 'numeric' });
}

export function BankScreen() {
  const s = useStore();
  const { world, session, me, partner } = s;
  const today = dayKey(Date.now());
  const [day, setDay] = useState(today);
  const [adding, setAdding] = useState<MoneyKind | null>(null);
  const [editing, setEditing] = useState<MoneyEntry | null>(null);
  const [editingSnap, setEditingSnap] = useState<SavingsSnapshot | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);
  const [savingsOpen, setSavingsOpen] = useState(false);
  const [savingsGoalOpen, setSavingsGoalOpen] = useState(false);
  const uid = session?.userId ?? '';
  const ids = useMemo(() => world?.profiles.map((p) => p.id) ?? [], [world]);
  const month = monthKey(day);
  const summary = useMemo(() => (world ? monthSummary(world, month) : null), [world, month]);
  const past = useMemo(() => (world ? loggedMonths(world).filter((m) => m < monthKey(today)) : []), [world, today]);
  if (!world || !me || !summary) return null;

  const dt = dayTotals(world.money, day, ids);
  const players = [me, partner].filter(Boolean) as NonNullable<typeof me>[];
  const goal = world.crew.monthly_goal;

  return (
    <div className="screen">
      <div className="screen-header">
        <div>
          <div className="hud dim" style={{ fontSize: 13 }}>Real-life money</div>
          <h1 className="display">Bank</h1>
        </div>
        <div className="hud dim" style={{ fontSize: 13, textAlign: 'right' }}>{world.crew.name}</div>
      </div>

      {/* ─── the day ─── */}
      <div className="card bank-day rise">
        <div className="day-nav">
          <button className="icon-btn" aria-label="Previous day" onClick={() => setDay(shiftDay(day, -1))}><Icon name="chevron" style={{ transform: 'rotate(180deg)' }} /></button>
          <div className="grow center">
            <div className="display" style={{ fontSize: 26 }}>{prettyDay(day, today)}</div>
            {day !== today && <button className="hud dim" style={{ fontSize: 12 }} onClick={() => setDay(today)}>Back to today</button>}
          </div>
          <button className="icon-btn" aria-label="Next day" disabled={day >= today} style={{ opacity: day >= today ? 0.3 : 1 }} onClick={() => setDay(shiftDay(day, 1))}><Icon name="chevron" /></button>
        </div>

        <div className="money-trio">
          <div><div className="label">Made</div><div className="money-big" title={formatMoney(dt.made)}>{formatMoneyCompact(dt.made)}</div></div>
          <div><div className="label">Spent</div><div className="money-big" title={formatMoney(dt.spent)}>{formatMoneyCompact(dt.spent)}</div></div>
          <div>
            <div className="label">{dt.saved >= 0 ? 'Left over' : 'Over'}</div>
            <div className="money-big row" style={{ gap: 6, justifyContent: 'center' }}>
              <span className="dot" style={{ background: dt.saved >= 0 ? SAVED_COLOR : OVERSPENT_COLOR }} /><span title={formatMoney(Math.abs(dt.saved))}>{formatMoneyCompact(Math.abs(dt.saved))}</span>
            </div>
          </div>
        </div>

        <div className="col" style={{ gap: 6, marginTop: 6 }}>
          {players.map((p) => {
            const t = dt.byUser[p.id];
            return (
              <div key={p.id} className="person-row">
                <Avatar p={p} size={28} />
                <span className="hud grow" style={{ fontSize: 15 }}>{p.id === uid ? `${p.name} (you)` : p.name}</span>
                <span className="hud dim" style={{ fontSize: 14 }}>made <b className="tnum">{formatMoney(t.made)}</b></span>
                <span className="hud dim" style={{ fontSize: 14 }}>spent <b className="tnum">{formatMoney(t.spent)}</b></span>
              </div>
            );
          })}
        </div>

        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn made grow" onClick={() => { sfx.tap(); setAdding('made'); }}><Icon name="plus" size={18} /> I made</button>
          <button className="btn spent grow" onClick={() => { sfx.tap(); setAdding('spent'); }}><Icon name="cash" size={18} /> I spent</button>
        </div>
      </div>

      {dt.entries.length > 0 && (
        <div className="col" style={{ gap: 6, marginTop: 10 }}>
          {dt.entries.map((e) => {
            const who = world.profiles.find((p) => p.id === e.user_id) ?? null;
            const mine = e.user_id === uid;
            return (
              <button key={e.id} className="entry-row" disabled={!mine} aria-label={mine ? `Change ${e.note || categoryLabel(e.kind, e.category)}` : undefined}
                onClick={() => { if (mine) { sfx.tap(); setEditing(e); } }}>
                <Avatar p={who} size={26} />
                <div className="grow" style={{ textAlign: 'left' }}>
                  <div style={{ fontWeight: 600 }}>{e.note || categoryLabel(e.kind, e.category)}</div>
                  <div className="dim hud" style={{ fontSize: 12 }}>{categoryLabel(e.kind, e.category)} · {who?.name}</div>
                </div>
                <span className={`entry-amt tnum ${e.kind}`}>{e.kind === 'made' ? '+' : '−'}{formatMoney(e.amount)}</span>
                {mine && <Icon name="edit" size={14} className="entry-edit" />}
              </button>
            );
          })}
          <div className="mute hud center" style={{ fontSize: 11 }}>Tap one of your own entries to change or delete it</div>
        </div>
      )}

      {/* ─── the month ─── */}
      <div className="section-title">{monthLabel(month)} so far</div>
      <div className="card month-card">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="grow">
            <div className="label">{summary.saved >= 0 ? 'Left over this month' : 'Overspent this month'}</div>
            <div className="display money-hero">{formatMoney(Math.abs(summary.saved))}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="hud dim" style={{ fontSize: 13 }}>Made <b className="tnum">{formatMoney(summary.made)}</b></div>
            <div className="hud dim" style={{ fontSize: 13 }}>Spent <b className="tnum">{formatMoney(summary.spent)}</b></div>
            {summary.made > 0 && <div className="hud dim" style={{ fontSize: 13 }}>Kept <b>{Math.round(summary.savingsRate * 100)}%</b></div>}
          </div>
        </div>
        {goal ? (
          <div style={{ marginTop: 12 }}>
            <XpBar progress={Math.max(0, summary.saved) / goal} height={8} color="linear-gradient(90deg,#2fa8d0,#7fe0ff)" />
            <div className="row hud dim" style={{ fontSize: 12, justifyContent: 'space-between', marginTop: 6 }}>
              <span>{summary.saved >= goal ? 'Goal reached!' : `${formatMoney(Math.max(0, goal - summary.saved))} to go`}</span>
              <button className="hud" style={{ color: 'var(--text)' }} onClick={() => setGoalOpen(true)}>Goal {formatMoney(goal)} ✎</button>
            </div>
          </div>
        ) : (
          <button className="btn sm ghost" style={{ marginTop: 12 }} onClick={() => setGoalOpen(true)}><Icon name="target" size={16} /> Set a monthly savings goal</button>
        )}
        <DailyChart days={summary.daily} selected={day} today={today} onPick={setDay} />
      </div>

      {/* ─── the savings ─── */}
      <div className="section-title">Savings</div>
      <SavingsCard world={world} uid={uid} onUpdate={() => { sfx.tap(); setSavingsOpen(true); }} onGoal={() => setSavingsGoalOpen(true)} onEdit={(x) => { sfx.tap(); setEditingSnap(x); }} />

      {past.length > 0 && (
        <>
          <div className="section-title">Monthly reports</div>
          <div className="col" style={{ gap: 8 }}>
            {past.map((m) => {
              const sm = monthSummary(world, m);
              return (
                <button key={m} className="card report-row" onClick={() => s.showMonthRecap(m)}>
                  <Icon name="calendar" size={22} />
                  <div className="grow" style={{ textAlign: 'left' }}>
                    <div className="display" style={{ fontSize: 22 }}>{monthLabel(m)}</div>
                    <div className="hud dim" style={{ fontSize: 12 }}>Made {formatMoney(sm.made)} · Spent {formatMoney(sm.spent)}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="label">{sm.saved >= 0 ? 'Left over' : 'Over'}</div>
                    <div className="row hud" style={{ gap: 6, fontSize: 18 }}><span className="dot" style={{ background: sm.saved >= 0 ? SAVED_COLOR : OVERSPENT_COLOR }} /><span className="tnum">{formatMoney(Math.abs(sm.saved))}</span></div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {adding && <AddMoney kind={adding} day={day} onClose={() => setAdding(null)} />}
      {editing && <AddMoney kind={editing.kind} day={editing.day} entry={editing} onClose={() => setEditing(null)} />}
      {goalOpen && <GoalSheet onClose={() => setGoalOpen(false)} />}
      {savingsOpen && <UpdateBalance onClose={() => setSavingsOpen(false)} />}
      {editingSnap && <UpdateBalance snap={editingSnap} onClose={() => setEditingSnap(null)} />}
      {savingsGoalOpen && <SavingsGoalSheet onClose={() => setSavingsGoalOpen(false)} />}
    </div>
  );
}

/** One column per day: what was left over that day (up) or overspent (down). Tap a day to open it. */
function DailyChart({ days, selected, today, onPick }: { days: { day: string; saved: number; logged: boolean }[]; selected: string; today: string; onPick: (d: string) => void }) {
  const max = Math.max(1, ...days.map((d) => Math.abs(d.saved)));
  const H = 64; // px each side of the zero line
  const sel = days.find((d) => d.day === selected);
  return (
    <div className="daily-chart">
      <div className="chart-head">
        <span className="hud dim" style={{ fontSize: 12 }}>Left over each day</span>
        <span className="legend hud"><span className="dot" style={{ background: SAVED_COLOR }} />Saved <span className="dot" style={{ background: OVERSPENT_COLOR, marginLeft: 10 }} />Overspent</span>
      </div>
      {sel?.logged && (
        <div className="chart-readout hud">
          {Number(sel.day.slice(8))} · {sel.saved >= 0 ? 'left over' : 'overspent'} <b className="tnum">{formatMoney(Math.abs(sel.saved))}</b>
        </div>
      )}
      <div className="chart-plot" role="img" aria-label="Money left over or overspent each day this month" style={{ height: H * 2 }}>
        <div className="chart-zero" style={{ top: H }} />
        {days.map((d) => {
          const h = d.logged ? Math.max(2, (Math.abs(d.saved) / max) * (H - 4)) : 0;
          const future = d.day > today;
          return (
            <button key={d.day} className={`chart-col ${d.day === selected ? 'sel' : ''}`} disabled={future}
              aria-label={`${d.day}: ${d.logged ? (d.saved >= 0 ? 'left over ' : 'overspent ') + formatMoney(Math.abs(d.saved)) : 'nothing logged'}`}
              onClick={() => onPick(d.day)}>
              {d.logged ? (
                <span className={`bar ${d.saved >= 0 ? 'up' : 'down'}`} style={{
                  height: h, background: d.saved >= 0 ? SAVED_COLOR : OVERSPENT_COLOR,
                  ...(d.saved >= 0 ? { bottom: H } : { top: H }),
                }} />
              ) : !future && <span className="nolog" style={{ top: H - 2 }} />}
            </button>
          );
        })}
      </div>
      <div className="chart-axis hud">
        {days.map((d, i) => <span key={d.day}>{[0, 7, 14, 21, 28].includes(i) ? i + 1 : ''}</span>)}
      </div>
      <details className="chart-table">
        <summary className="hud dim">Show as table</summary>
        <table>
          <thead><tr><th>Day</th><th>Left over / overspent</th></tr></thead>
          <tbody>{days.filter((d) => d.logged).map((d) => <tr key={d.day}><td>{d.day}</td><td className="tnum">{formatMoney(d.saved)}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}

function AddMoney({ kind: initial, day: initialDay, entry, onClose }: { kind: MoneyKind; day: string; entry?: MoneyEntry; onClose: () => void }) {
  const s = useStore();
  const [kind, setKind] = useState<MoneyKind>(initial);
  const [amount, setAmount] = useState(entry ? String(entry.amount) : '');
  const [category, setCategory] = useState(entry?.category ?? (initial === 'made' ? 'salary' : 'food'));
  const [note, setNote] = useState(entry?.note ?? '');
  const [day, setDay] = useState(initialDay);
  const cats = kind === 'made' ? MADE_CATEGORIES : SPENT_CATEGORIES;
  const value = Number(amount.replace(/[^0-9.]/g, ''));
  const valid = value > 0 && value < 10_000_000;
  const [busy, guard] = useBusy();
  const save = () => guard(async () => {
    if (!valid) return;
    const e = { kind, amount: Math.round(value * 100) / 100, category, note: note.trim(), day };
    const ok = entry
      ? await s.run(async () => { await backend.updateMoney(entry.id, e); return true; }, 'Entry updated')
      : await s.run(async () => { await backend.addMoney(e); return true; }, `${kind === 'made' ? 'Made' : 'Spent'} ${formatMoney(value)} logged`);
    if (ok) { if (!entry) sfx.cash(); onClose(); }
  });
  const remove = () => guard(async () => {
    if (!entry || !(await confirmAsk({ title: `Delete “${entry.note || categoryLabel(entry.kind, entry.category)}”?`, body: `${formatMoney(entry.amount)} comes off ${prettyDay(entry.day, dayKey(Date.now()))}.`, ok: 'Delete' }))) return;
    const ok = await s.run(async () => { await backend.deleteMoney(entry.id); return true; }, 'Entry deleted');
    if (ok) onClose();
  });
  return (
    <Sheet onClose={onClose} accent={kind === 'made' ? SAVED_COLOR : OVERSPENT_COLOR}>
      <div className="sheet-body">
        <div className="seg">
          <button className={`seg-btn hud ${kind === 'made' ? 'on' : ''}`} onClick={() => { setKind('made'); setCategory('salary'); }}>I made</button>
          <button className={`seg-btn hud ${kind === 'spent' ? 'on' : ''}`} onClick={() => { setKind('spent'); setCategory('food'); }}>I spent</button>
        </div>
        <div className="amount-wrap">
          <span className="display">$</span>
          <input className="amount-input display" data-autofocus inputMode="decimal" placeholder="0" value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </div>
        <div className="field"><label>{kind === 'made' ? 'From' : 'On'}</label>
          <div className="chips">{cats.map((c) => <button key={c.id} className={`chip ${category === c.id ? 'on' : ''}`} onClick={() => setCategory(c.id)}><Icon name={c.icon} size={15} /> {c.label}</button>)}</div>
        </div>
        <div className="row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
          <div className="field grow"><label>Note</label><input className="input" maxLength={60} placeholder={kind === 'made' ? 'e.g. Paycheck' : 'e.g. Dinner in the Village'} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="field" style={{ width: 150 }}><label>Day</label><input className="input" type="date" max={dayKey(Date.now())} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></div>
        </div>
        {entry ? (
          <div className="sheet-actions">
            <button className="btn bad" disabled={busy} onClick={remove}><Icon name="trash" size={16} /> Delete</button>
            <button className={`btn grow ${kind}`} disabled={!valid || busy} onClick={save}>Save changes</button>
          </div>
        ) : (
          <button className={`btn block ${kind}`} style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>Log {valid ? formatMoney(value) : ''}</button>
        )}
      </div>
    </Sheet>
  );
}

function GoalSheet({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const [goal, setGoal] = useState(String(s.world?.crew.monthly_goal ?? 1000));
  return (
    <Sheet onClose={onClose} accent={SAVED_COLOR}>
      <div className="sheet-body">
        <div className="display" style={{ fontSize: 28 }}>Monthly savings goal</div>
        <p className="dim" style={{ marginTop: 4 }}>How much you want to keep together each month (made minus spent).</p>
        <div className="chips" style={{ marginBottom: 10 }}>{[500, 1000, 1500, 2500].map((g) => <button key={g} className={`chip ${goal === String(g) ? 'on' : ''}`} onClick={() => setGoal(String(g))}>{formatMoney(g)}</button>)}</div>
        <input className="input" inputMode="decimal" value={goal} onChange={(e) => setGoal(e.target.value.replace(/[^0-9.]/g, ''))} />
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn ghost" onClick={async () => { await s.run(() => backend.updateCrew({ monthly_goal: null }), 'Goal removed'); onClose(); }}>Remove</button>
          <button className="btn primary grow" disabled={!(Number(goal) > 0)} onClick={async () => { await s.run(() => backend.updateCrew({ monthly_goal: Number(goal) }), 'Goal saved'); onClose(); }}>Save goal</button>
        </div>
      </div>
    </Sheet>
  );
}

/** Real money already put away: latest balance per account (Joint + each of you), how it grew, and the big goal. */
function SavingsCard({ world, uid, onUpdate, onGoal, onEdit }: { world: World; uid: string; onUpdate: () => void; onGoal: () => void; onEdit: (x: SavingsSnapshot) => void }) {
  const snaps = world.savings;
  const { total, change, since, asOf, baselineOnly } = savingsChange(snaps);
  const history = useMemo(() => savingsHistory(snaps), [snaps]);
  const accounts = [...latestByAccount(snaps).values()].sort((a, b) => (a.owner ? 1 : 0) - (b.owner ? 1 : 0));
  const deltas = useMemo(() => new Map(accountChanges(snaps).map((c) => [c.snap.id, c.delta])), [snaps]);
  const recent = [...snaps].sort((a, b) => (a.day !== b.day ? b.day.localeCompare(a.day) : b.created_at.localeCompare(a.created_at))).slice(0, 8);
  const goal = world.crew.savings_goal;
  const label = world.crew.savings_goal_label?.trim();
  return (
    <div className="card savings-card">
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="grow">
          <div className="label">Total savings</div>
          <div className="display money-hero savings-total tnum">{formatMoney(total)}</div>
          {change != null && since && (
            <div className={`hud savings-change ${change > 0 ? 'up' : change < 0 ? 'down' : ''}`}>
              {change > 0 ? '+' : change < 0 ? '−' : '±'}{formatMoney(Math.abs(change))} since {shortDay(since)}
            </div>
          )}
          {baselineOnly && asOf && <div className="hud savings-change dim">Starting balance as of {shortDay(asOf)}</div>}
        </div>
        <Sparkline points={history.map((h) => h.total)} />
      </div>

      {accounts.length > 0 && (
        <div className="savings-accounts">
          {accounts.map((a) => (
            <div key={a.owner ?? 'joint'} className="savings-acc">
              <div className="label">{accountLabel(a.owner, world)}</div>
              <div className="hud tnum savings-acc-balance">{formatMoney(a.balance)}</div>
              <div className="hud dim savings-acc-date">{shortDay(a.day)}</div>
            </div>
          ))}
        </div>
      )}

      {goal ? (
        <div className="savings-goal" style={{ marginTop: 14 }}>
          <div className="row hud" style={{ justifyContent: 'space-between', fontSize: 13, marginBottom: 6 }}>
            <span><Icon name="plane" size={14} /> {label || 'Savings goal'}</span>
            <span className="tnum">{Math.min(100, Math.round((total / goal) * 100))}% of {formatMoney(goal)}</span>
          </div>
          <XpBar progress={total / goal} height={8} color="linear-gradient(90deg,#2fa8d0,#7fe0ff)" />
          <div className="row hud dim" style={{ fontSize: 12, justifyContent: 'space-between', marginTop: 6 }}>
            <span>{total >= goal ? 'Goal reached!' : `${formatMoney(goal - total)} to go`}</span>
            <button className="hud savings-goal-edit" style={{ color: 'var(--text)' }} onClick={onGoal}>Edit goal ✎</button>
          </div>
        </div>
      ) : (
        <button className="btn sm ghost savings-goal-edit" style={{ marginTop: 12 }} onClick={onGoal}><Icon name="target" size={16} /> Set a savings goal</button>
      )}

      <button className="btn block" style={{ marginTop: 14, background: SAVED_COLOR, color: '#fff' }} onClick={onUpdate}><Icon name="piggy" size={18} /> Update balance</button>

      {recent.length > 0 && (
        <details className="savings-history">
          <summary className="hud dim">Balance updates</summary>
          <div className="col" style={{ gap: 6, marginTop: 8 }}>
            {recent.map((x) => {
              const mine = x.user_id === uid;
              return (
                <button key={x.id} className="entry-row" disabled={!mine} aria-label={mine ? `Change the ${accountLabel(x.owner, world)} update` : undefined}
                  onClick={() => mine && onEdit(x)}>
                  <div className="grow" style={{ textAlign: 'left' }}>
                    <div style={{ fontWeight: 600 }}>{accountLabel(x.owner, world)}{x.note ? ` · ${x.note}` : ''}</div>
                    <div className="dim hud" style={{ fontSize: 12 }}>{new Date(x.day + 'T12:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}{deltas.get(x.id) == null ? ' · starting balance' : ''}</div>
                  </div>
                  <span className="hud tnum">{formatMoney(x.balance)}</span>
                  {mine && <Icon name="edit" size={14} className="entry-edit" />}
                </button>
              );
            })}
          </div>
        </details>
      )}
    </div>
  );
}

function Sparkline({ points }: { points: number[] }) {
  if (points.length < 2) return null;
  const W = 110, H = 44;
  const min = Math.min(...points), max = Math.max(...points);
  const span = max - min || 1;
  const xy = points.map((v, i) => [(i / (points.length - 1)) * W, H - 3 - ((v - min) / span) * (H - 6)] as const);
  const line = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [lx, ly] = xy[xy.length - 1];
  return (
    <svg className="sparkline" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label="Savings over time">
      <polyline points={`0,${H} ${line} ${W},${H}`} fill="rgba(47,168,208,0.15)" stroke="none" />
      <polyline points={line} fill="none" stroke={SAVED_COLOR} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={3.5} fill={SAVED_COLOR} />
    </svg>
  );
}

function UpdateBalance({ snap, onClose }: { snap?: SavingsSnapshot; onClose: () => void }) {
  const s = useStore();
  const world = s.world!;
  const latest = latestByAccount(world.savings);
  const [owner, setOwner] = useState<string | null>(snap ? snap.owner : null);
  const [amount, setAmount] = useState(snap ? String(snap.balance) : '');
  const [day, setDay] = useState(snap?.day ?? dayKey(Date.now()));
  const [note, setNote] = useState(snap?.note ?? '');
  const current = snap ? undefined : latest.get(owner ?? 'joint')?.balance;
  const value = Number(amount);
  const valid = amount !== '' && value >= 0 && value < 1_000_000_000;
  const [busy, guard] = useBusy();
  const save = () => guard(async () => {
    if (!valid) return;
    const balance = Math.round(value * 100) / 100;
    const ok = snap
      ? await s.run(async () => { await backend.updateSavings(snap.id, { day, balance, note: note.trim() }); return true; }, 'Balance update changed')
      : await s.run(async () => { await backend.addSavings({ owner, day, balance, note: note.trim() }); return true; }, `${accountLabel(owner, world)} balance updated`);
    if (ok) { if (!snap) sfx.cash(); onClose(); }
  });
  const remove = () => guard(async () => {
    if (!snap || !(await confirmAsk({ title: `Delete the ${accountLabel(snap.owner, world)} update from ${shortDay(snap.day)}?`, body: 'The balance before it counts again.', ok: 'Delete' }))) return;
    const ok = await s.run(async () => { await backend.deleteSavings(snap.id); return true; }, 'Balance update deleted');
    if (ok) onClose();
  });
  const accounts: (string | null)[] = [null, ...world.profiles.map((p) => p.id)];
  return (
    <Sheet onClose={onClose} accent={SAVED_COLOR}>
      <div className="sheet-body savings-sheet">
        <div className="display" style={{ fontSize: 28 }}>{snap ? `Change ${accountLabel(snap.owner, world)} update` : 'Update balance'}</div>
        <p className="dim" style={{ marginTop: 4 }}>{snap ? 'Fix a typo or the date. The account stays the same.' : "What's in the account right now. Only the newest balance of each account counts."}</p>
        {!snap && (
          <div className="chips" style={{ marginTop: 10 }}>
            {accounts.map((o) => <button key={o ?? 'joint'} className={`chip ${owner === o ? 'on' : ''}`} onClick={() => setOwner(o)}>{accountLabel(o, world)}</button>)}
          </div>
        )}
        <div className="amount-wrap">
          <span className="display">$</span>
          <input className="amount-input display" data-autofocus inputMode="decimal" placeholder={current != null ? String(current) : '0'} value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </div>
        {current == null && <div className="hud dim center" style={{ fontSize: 12 }}>First balance for this account. It's the starting point, not counted as growth.</div>}
        {current != null && <div className="hud dim center" style={{ fontSize: 12 }}>Last time: {formatMoney(current)}{valid ? ` · ${value - current >= 0 ? '+' : '−'}${formatMoney(Math.abs(value - current))}` : ''}</div>}
        <div className="row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
          <div className="field grow"><label>Note</label><input className="input" maxLength={60} placeholder="e.g. Bonus went in" value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="field" style={{ width: 150 }}><label>As of</label><input className="input" type="date" max={dayKey(Date.now())} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></div>
        </div>
        {snap ? (
          <div className="sheet-actions">
            <button className="btn bad" disabled={busy} onClick={remove}><Icon name="trash" size={16} /> Delete</button>
            <button className="btn grow primary" disabled={!valid || busy} onClick={save}>Save changes</button>
          </div>
        ) : (
          <button className="btn block primary" style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>Save {valid ? formatMoney(value) : ''}</button>
        )}
      </div>
    </Sheet>
  );
}

function SavingsGoalSheet({ onClose }: { onClose: () => void }) {
  const s = useStore();
  const crew = s.world!.crew;
  const [goal, setGoal] = useState(String(crew.savings_goal ?? ''));
  const [label, setLabel] = useState(crew.savings_goal_label ?? '');
  return (
    <Sheet onClose={onClose} accent={SAVED_COLOR}>
      <div className="sheet-body savings-goal-sheet">
        <div className="display" style={{ fontSize: 28 }}>Savings goal</div>
        <p className="dim" style={{ marginTop: 4 }}>What you're saving up for together.</p>
        <div className="field" style={{ marginTop: 10 }}><label>For</label><input className="input" maxLength={40} placeholder="e.g. Japan trip" value={label} onChange={(e) => setLabel(e.target.value)} /></div>
        <div className="field"><label>Amount</label><input className="input" inputMode="decimal" placeholder="20000" value={goal} onChange={(e) => setGoal(e.target.value.replace(/[^0-9.]/g, ''))} /></div>
        <div className="row" style={{ marginTop: 14 }}>
          {crew.savings_goal != null && <button className="btn ghost" onClick={async () => { await s.run(() => backend.updateCrew({ savings_goal: null, savings_goal_label: '' }), 'Goal removed'); onClose(); }}>Remove</button>}
          <button className="btn primary grow" disabled={!(Number(goal) > 0)} onClick={async () => { await s.run(() => backend.updateCrew({ savings_goal: Number(goal), savings_goal_label: label.trim() }), 'Goal saved'); onClose(); }}>Save goal</button>
        </div>
      </div>
    </Sheet>
  );
}
