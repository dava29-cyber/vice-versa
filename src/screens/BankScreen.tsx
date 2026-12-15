import { useMemo, useState } from 'react';
import { useStore } from '../store';
import { backend } from '../backend';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { XpBar } from '../components/XpBar';
import { dayKey } from '../game/stats';
import {
  MADE_CATEGORIES, SPENT_CATEGORIES, categoryLabel, dayTotals, formatMoney, loggedMonths, monthKey,
  monthLabel, monthSummary,
} from '../game/money';
import type { MoneyKind } from '../game/types';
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
  const [goalOpen, setGoalOpen] = useState(false);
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
          <div><div className="label">Made</div><div className="money-big">{formatMoney(dt.made)}</div></div>
          <div><div className="label">Spent</div><div className="money-big">{formatMoney(dt.spent)}</div></div>
          <div>
            <div className="label">{dt.saved >= 0 ? 'Saved' : 'Over'}</div>
            <div className="money-big row" style={{ gap: 6, justifyContent: 'center' }}>
              <span className="dot" style={{ background: dt.saved >= 0 ? SAVED_COLOR : OVERSPENT_COLOR }} />{formatMoney(Math.abs(dt.saved))}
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
              <button key={e.id} className="entry-row" disabled={!mine}
                onClick={() => mine && confirm(`Delete “${e.note || categoryLabel(e.kind, e.category)}”?`) && s.run(() => backend.deleteMoney(e.id))}>
                <Avatar p={who} size={26} />
                <div className="grow" style={{ textAlign: 'left' }}>
                  <div style={{ fontWeight: 600 }}>{e.note || categoryLabel(e.kind, e.category)}</div>
                  <div className="dim hud" style={{ fontSize: 12 }}>{categoryLabel(e.kind, e.category)} · {who?.name}</div>
                </div>
                <span className={`entry-amt tnum ${e.kind}`}>{e.kind === 'made' ? '+' : '−'}{formatMoney(e.amount)}</span>
              </button>
            );
          })}
          <div className="mute hud center" style={{ fontSize: 11 }}>Tap one of your own entries to delete it</div>
        </div>
      )}

      {/* ─── the month ─── */}
      <div className="section-title">{monthLabel(month)} so far</div>
      <div className="card month-card">
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="grow">
            <div className="label">{summary.saved >= 0 ? 'Saved together' : 'Overspent'}</div>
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
                    <div className="label">{sm.saved >= 0 ? 'Saved' : 'Over'}</div>
                    <div className="row hud" style={{ gap: 6, fontSize: 18 }}><span className="dot" style={{ background: sm.saved >= 0 ? SAVED_COLOR : OVERSPENT_COLOR }} /><span className="tnum">{formatMoney(Math.abs(sm.saved))}</span></div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}

      {adding && <AddMoney kind={adding} day={day} onClose={() => setAdding(null)} />}
      {goalOpen && <GoalSheet onClose={() => setGoalOpen(false)} />}
    </div>
  );
}

/** One column per day: what you saved that day (up) or overspent (down). Tap a day to open it. */
function DailyChart({ days, selected, today, onPick }: { days: { day: string; saved: number; logged: boolean }[]; selected: string; today: string; onPick: (d: string) => void }) {
  const max = Math.max(1, ...days.map((d) => Math.abs(d.saved)));
  const H = 64; // px each side of the zero line
  const sel = days.find((d) => d.day === selected);
  return (
    <div className="daily-chart">
      <div className="chart-head">
        <span className="hud dim" style={{ fontSize: 12 }}>Saved each day</span>
        <span className="legend hud"><span className="dot" style={{ background: SAVED_COLOR }} />Saved <span className="dot" style={{ background: OVERSPENT_COLOR, marginLeft: 10 }} />Overspent</span>
      </div>
      {sel?.logged && (
        <div className="chart-readout hud">
          {Number(sel.day.slice(8))} · {sel.saved >= 0 ? 'saved' : 'overspent'} <b className="tnum">{formatMoney(Math.abs(sel.saved))}</b>
        </div>
      )}
      <div className="chart-plot" role="img" aria-label="Money saved or overspent each day this month" style={{ height: H * 2 }}>
        <div className="chart-zero" style={{ top: H }} />
        {days.map((d) => {
          const h = d.logged ? Math.max(2, (Math.abs(d.saved) / max) * (H - 4)) : 0;
          const future = d.day > today;
          return (
            <button key={d.day} className={`chart-col ${d.day === selected ? 'sel' : ''}`} disabled={future}
              aria-label={`${d.day}: ${d.logged ? (d.saved >= 0 ? 'saved ' : 'overspent ') + formatMoney(Math.abs(d.saved)) : 'nothing logged'}`}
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
          <thead><tr><th>Day</th><th>Saved / overspent</th></tr></thead>
          <tbody>{days.filter((d) => d.logged).map((d) => <tr key={d.day}><td>{d.day}</td><td className="tnum">{formatMoney(d.saved)}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}

function AddMoney({ kind: initial, day: initialDay, onClose }: { kind: MoneyKind; day: string; onClose: () => void }) {
  const s = useStore();
  const [kind, setKind] = useState<MoneyKind>(initial);
  const [amount, setAmount] = useState('');
  const [category, setCategory] = useState(initial === 'made' ? 'salary' : 'food');
  const [note, setNote] = useState('');
  const [day, setDay] = useState(initialDay);
  const cats = kind === 'made' ? MADE_CATEGORIES : SPENT_CATEGORIES;
  const value = Number(amount.replace(/[^0-9.]/g, ''));
  const valid = value > 0 && value < 10_000_000;
  const save = async () => {
    if (!valid) return;
    sfx.cash();
    await s.run(() => backend.addMoney({ kind, amount: Math.round(value * 100) / 100, category, note: note.trim(), day }), `${kind === 'made' ? 'Made' : 'Spent'} ${formatMoney(value)} logged`);
    onClose();
  };
  return (
    <Sheet onClose={onClose} accent={kind === 'made' ? SAVED_COLOR : OVERSPENT_COLOR}>
      <div className="sheet-body">
        <div className="seg">
          <button className={`seg-btn hud ${kind === 'made' ? 'on' : ''}`} onClick={() => { setKind('made'); setCategory('salary'); }}>I made</button>
          <button className={`seg-btn hud ${kind === 'spent' ? 'on' : ''}`} onClick={() => { setKind('spent'); setCategory('food'); }}>I spent</button>
        </div>
        <div className="amount-wrap">
          <span className="display">$</span>
          <input className="amount-input display" autoFocus inputMode="decimal" placeholder="0" value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^0-9.]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </div>
        <div className="field"><label>{kind === 'made' ? 'From' : 'On'}</label>
          <div className="chips">{cats.map((c) => <button key={c.id} className={`chip ${category === c.id ? 'on' : ''}`} onClick={() => setCategory(c.id)}><Icon name={c.icon} size={15} /> {c.label}</button>)}</div>
        </div>
        <div className="row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
          <div className="field grow"><label>Note</label><input className="input" maxLength={60} placeholder={kind === 'made' ? 'e.g. Paycheck' : 'e.g. Dinner in the Village'} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="field" style={{ width: 150 }}><label>Day</label><input className="input" type="date" max={dayKey(Date.now())} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></div>
        </div>
        <button className={`btn block ${kind}`} style={{ marginTop: 16 }} disabled={!valid} onClick={save}>Log {valid ? formatMoney(value) : ''}</button>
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
