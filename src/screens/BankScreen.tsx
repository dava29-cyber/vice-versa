import { useEffect, useMemo, useState } from 'react';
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
  amountInput, categoryLabel, dayTotals, formatMoney, formatMoneyCompact, loggedMonths, monthKey,
  monthLabel, monthSummary,
} from '../game/money';
import { accountChanges, accountLabel, latestByAccount, savingsChange, savingsHistory } from '../game/savings';
import type { MoneyEntry, MoneyKind, MoneyScope, SavingsSnapshot, World } from '../game/types';
import { cashFlow, categoriesFor, inView, scopeOf, type MoneyView } from '../game/finance';
import { Budgets, CategoriesSheet, CategoryEdit, MonthsCompared } from './bank/MonthPlan';
import { BillsTab } from './bank/Bills';
import { GoalsTab } from './bank/Goals';
import { ViewChips } from './bank/common';

const shortDay = (d: string) => fmtDate(d, { month: 'short', day: 'numeric', ...(d.slice(0, 4) !== String(new Date().getFullYear()) ? { year: 'numeric' } : {}) });
import { sfx } from '../lib/sound';
import { fill, tr, useT } from '../i18n';
import { capFirst, fmtDate } from '../i18n/format';

export { SAVED_COLOR, OVERSPENT_COLOR } from './bank/common';
import { SAVED_COLOR, OVERSPENT_COLOR } from './bank/common';
import { Bell } from '../components/Bell';
import { ChatButton } from '../components/ChatButton';

type BankTab = 'day' | 'month' | 'bills' | 'goals';
const BANK_TABS: BankTab[] = ['day', 'month', 'bills', 'goals'];
const startTab = (): BankTab => {
  // a deep link, or the calendar asking for the Bills tab once
  const q = (new URLSearchParams(location.search).get('bank') ?? sessionStorage.getItem('vv-bank-focus')) as BankTab | null;
  return q && BANK_TABS.includes(q) ? q : 'day';
};

function shiftDay(day: string, by: number): string {
  const [y, m, d] = day.split('-').map(Number);
  return dayKey(new Date(y, m - 1, d + by, 12));
}

function prettyDay(day: string, today: string): string {
  if (day === today) return tr().bank.today;
  if (day === shiftDay(today, -1)) return tr().bank.yesterday;
  return capFirst(fmtDate(day, { weekday: 'long', month: 'short', day: 'numeric' }));
}

export function BankScreen() {
  const t = useT();
  const s = useStore();
  const { world, session, me, partner } = s;
  const today = dayKey(Date.now());
  const [day, setDay] = useState(today);
  const [adding, setAdding] = useState<MoneyKind | null>(null);
  const [editing, setEditing] = useState<MoneyEntry | null>(null);
  const [editingSnap, setEditingSnap] = useState<SavingsSnapshot | null>(null);
  const [goalOpen, setGoalOpen] = useState(false);
  const [savingsOpen, setSavingsOpen] = useState(false);
  const [tab, setTab] = useState<BankTab>(startTab);
  useEffect(() => sessionStorage.removeItem('vv-bank-focus'), []); // read once (not in the initializer: it may run twice)
  const [view, setView] = useState<MoneyView>('all');
  const [catsOpen, setCatsOpen] = useState(false);
  const uid = session?.userId ?? '';
  const ids = useMemo(() => world?.profiles.map((p) => p.id) ?? [], [world]);
  const month = monthKey(day);
  // the month as the chosen view sees it (whose money); the day stays everyone's
  const viewWorld = useMemo(() => (world && view !== 'all' ? { ...world, money: world.money.filter((e) => inView(e, view)) } : world), [world, view]);
  const summary = useMemo(() => (viewWorld ? monthSummary(viewWorld, month) : null), [viewWorld, month]);
  const flow = useMemo(() => (world ? cashFlow(world, month, view, today) : null), [world, month, view, today]);
  const past = useMemo(() => (world ? loggedMonths(world).filter((m) => m < monthKey(today)) : []), [world, today]);
  if (!world || !me || !summary || !flow) return null;

  const dt = dayTotals(world.money, day, ids);
  const players = [me, partner].filter(Boolean) as NonNullable<typeof me>[];
  const goal = world.crew.monthly_goal;

  return (
    <div className="screen">
      <div className="screen-header">
        <div>
          <div className="hud dim" style={{ fontSize: 13 }}>{t.bank.realLife}</div>
          <h1 className="display">{t.bank.title}</h1>
        </div>
        <div className="head-actions">
          <div className="hud dim ellipsis" style={{ fontSize: 13, textAlign: 'right', maxWidth: 110 }}>{world.crew.name}</div>
          <ChatButton />
          <Bell />
        </div>
      </div>

      <div className="seg bank-tabs" role="tablist" aria-label={t.finance.tabsAria}>
        {BANK_TABS.map((k) => (
          <button key={k} role="tab" aria-selected={tab === k} className={`seg-btn hud ${tab === k ? 'on' : ''}`} onClick={() => { sfx.tap(); setTab(k); }}>{t.finance.tabs[k]}</button>
        ))}
      </div>

      {tab === 'day' && <>
      {/* ─── the day ─── */}
      <div className="card bank-day rise">
        <div className="day-nav">
          <button className="icon-btn" aria-label={t.bank.prevDay} onClick={() => setDay(shiftDay(day, -1))}><Icon name="chevron" style={{ transform: 'rotate(180deg)' }} /></button>
          <div className="grow center">
            <div className="display" style={{ fontSize: 26 }}>{prettyDay(day, today)}</div>
            {day !== today && <button className="hud dim" style={{ fontSize: 12 }} onClick={() => setDay(today)}>{t.bank.backToday}</button>}
          </div>
          <button className="icon-btn" aria-label={t.bank.nextDay} disabled={day >= today} style={{ opacity: day >= today ? 0.3 : 1 }} onClick={() => setDay(shiftDay(day, 1))}><Icon name="chevron" /></button>
        </div>

        <div className="money-trio">
          <div><div className="label">{t.bank.made}</div><div className="money-big" title={formatMoney(dt.made)}>{formatMoneyCompact(dt.made)}</div></div>
          <div><div className="label">{t.bank.spent}</div><div className="money-big" title={formatMoney(dt.spent)}>{formatMoneyCompact(dt.spent)}</div></div>
          <div>
            <div className="label">{dt.saved >= 0 ? t.bank.leftOver : t.bank.over}</div>
            <div className="money-big row" style={{ gap: 6, justifyContent: 'center' }}>
              <span className="dot" style={{ background: dt.saved >= 0 ? SAVED_COLOR : OVERSPENT_COLOR }} /><span title={formatMoney(Math.abs(dt.saved))}>{formatMoneyCompact(Math.abs(dt.saved))}</span>
            </div>
          </div>
        </div>

        <div className="col" style={{ gap: 6, marginTop: 6 }}>
          {players.map((p) => {
            const pt = dt.byUser[p.id];
            return (
              <div key={p.id} className="person-row">
                <Avatar p={p} size={28} />
                <span className="hud grow" style={{ fontSize: 15 }}>{p.id === uid ? fill(t.bank.meSuffix, { name: p.name }) : p.name}</span>
                <span className="hud dim" style={{ fontSize: 14 }}>{t.bank.madeSmall} <b className="tnum">{formatMoney(pt.made)}</b></span>
                <span className="hud dim" style={{ fontSize: 14 }}>{t.bank.spentSmall} <b className="tnum">{formatMoney(pt.spent)}</b></span>
              </div>
            );
          })}
        </div>

        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn made grow" onClick={() => { sfx.tap(); setAdding('made'); }}><Icon name="plus" size={18} /> {t.bank.iMade}</button>
          <button className="btn spent grow" onClick={() => { sfx.tap(); setAdding('spent'); }}><Icon name="cash" size={18} /> {t.bank.iSpent}</button>
        </div>
      </div>

      {dt.entries.length > 0 && (
        <div className="col" style={{ gap: 6, marginTop: 10 }}>
          {dt.entries.map((e) => {
            const who = world.profiles.find((p) => p.id === e.user_id) ?? null;
            const mine = e.user_id === uid;
            return (
              <button key={e.id} className="entry-row" disabled={!mine} aria-label={mine ? fill(t.bank.change, { what: e.note || categoryLabel(e.kind, e.category, world.categories) }) : undefined}
                onClick={() => { if (mine) { sfx.tap(); setEditing(e); } }}>
                <Avatar p={who} size={26} />
                <div className="grow" style={{ textAlign: 'left' }}>
                  <div style={{ fontWeight: 600 }}>{e.note || categoryLabel(e.kind, e.category, world.categories)}</div>
                  <div className="dim hud" style={{ fontSize: 12 }}>
                    {categoryLabel(e.kind, e.category, world.categories)} · {who?.name}
                    {scopeOf(e) === 'shared' && <span className="own-tag shared" style={{ marginLeft: 6 }}>{t.finance.sharedTag}</span>}
                    {e.private && <Icon name="lock" size={12} style={{ marginLeft: 6, verticalAlign: -1 }} aria-label={t.finance.onlyMe} />}
                    {e.recurring_id && <Icon name="repeat" size={12} style={{ marginLeft: 6, verticalAlign: -1 }} aria-label={t.finance.fromBill} />}
                  </div>
                </div>
                <span className={`entry-amt tnum ${e.kind}`}>{e.kind === 'made' ? '+' : '−'}{formatMoney(e.amount)}</span>
                {mine && <Icon name="edit" size={14} className="entry-edit" />}
              </button>
            );
          })}
          <div className="mute hud center" style={{ fontSize: 11 }}>{t.bank.tapOwn}</div>
        </div>
      )}

      </>}

      {tab === 'month' && <>
      {/* ─── the month ─── */}
      <ViewChips view={view} onChange={setView} me={me} partner={partner ?? null} />
      <div className="section-title">{fill(t.bank.soFar, { month: monthLabel(month) })}</div>
      <div className="card month-card">
        <div className="row month-top" style={{ alignItems: 'flex-end' }}>
          <div className="grow">
            <div className="label">{summary.saved >= 0 ? t.bank.leftMonth : t.bank.overMonth}</div>
            <div className="display money-hero">{formatMoney(Math.abs(summary.saved))}</div>
          </div>
          <div style={{ textAlign: 'right' }}>
            <div className="hud dim" style={{ fontSize: 13 }}>{t.bank.made} <b className="tnum">{formatMoney(summary.made)}</b></div>
            <div className="hud dim" style={{ fontSize: 13 }}>{t.bank.spent} <b className="tnum">{formatMoney(summary.spent)}</b></div>
            {summary.made > 0 && <div className="hud dim" style={{ fontSize: 13 }}>{t.bank.kept} <b>{Math.round(summary.savingsRate * 100)}%</b></div>}
          </div>
        </div>
        {(flow.expectedIn > 0 || flow.expectedOut > 0) && (
          <div className="projection" aria-label={t.finance.projection}>
            <div className="row" style={{ justifyContent: 'space-between' }}>
              <span className="label">{t.finance.projection}</span>
              <span className="hud dim" style={{ fontSize: 11 }}>{t.finance.notReal}</span>
            </div>
            <div className="row hud proj-line"><span className="grow dim">{t.finance.expectedIn}</span><span className="tnum">+{formatMoney(flow.expectedIn)}</span></div>
            <div className="row hud proj-line"><span className="grow dim">{t.finance.expectedOut}</span><span className="tnum">−{formatMoney(flow.expectedOut)}</span></div>
            <div className="row hud proj-total"><span className="grow">{flow.projectedNet >= 0 ? t.finance.projectedLeft : t.finance.projectedOver}</span><span className="tnum">≈ {formatMoney(Math.abs(flow.projectedNet))}</span></div>
          </div>
        )}
        {view !== 'all' ? null : goal ? (
          <div style={{ marginTop: 12 }}>
            <XpBar progress={Math.max(0, summary.saved) / goal} height={8} color="linear-gradient(90deg,#2fa8d0,#7fe0ff)" />
            <div className="row hud dim" style={{ fontSize: 12, justifyContent: 'space-between', marginTop: 6 }}>
              <span>{summary.saved >= goal ? t.bank.goalReached : fill(t.bank.toGo, { amt: formatMoney(Math.max(0, goal - summary.saved)) })}</span>
              <button className="hud" style={{ color: 'var(--text)' }} onClick={() => setGoalOpen(true)}>{fill(t.bank.goalBtn, { amt: formatMoney(goal) })}</button>
            </div>
          </div>
        ) : (
          <button className="btn sm ghost" style={{ marginTop: 12 }} onClick={() => setGoalOpen(true)}><Icon name="target" size={16} /> {t.bank.setMonthlyGoal}</button>
        )}
        <DailyChart days={summary.daily} selected={day} today={today} onPick={(d) => { setDay(d); setTab('day'); }} />
      </div>

      <Budgets world={world} month={month} view={view} today={today} uid={uid} />
      <MonthsCompared world={world} month={month} view={view} />
      <button className="btn sm ghost block cats-btn" style={{ marginTop: 12 }} onClick={() => setCatsOpen(true)}><Icon name="tag" size={15} /> {t.finance.manageCategories}</button>

      {past.length > 0 && (
        <>
          <div className="section-title">{t.bank.reports}</div>
          <div className="col" style={{ gap: 8 }}>
            {past.map((m) => {
              const sm = monthSummary(world, m);
              return (
                <button key={m} className="card report-row" onClick={() => s.showMonthRecap(m)}>
                  <Icon name="calendar" size={22} />
                  <div className="grow" style={{ textAlign: 'left' }}>
                    <div className="display" style={{ fontSize: 22 }}>{monthLabel(m)}</div>
                    <div className="hud dim" style={{ fontSize: 12 }}>{fill(t.bank.reportLine, { made: formatMoney(sm.made), spent: formatMoney(sm.spent) })}</div>
                  </div>
                  <div style={{ textAlign: 'right' }}>
                    <div className="label">{sm.saved >= 0 ? t.bank.leftOver : t.bank.over}</div>
                    <div className="row hud" style={{ gap: 6, fontSize: 18 }}><span className="dot" style={{ background: sm.saved >= 0 ? SAVED_COLOR : OVERSPENT_COLOR }} /><span className="tnum">{formatMoney(Math.abs(sm.saved))}</span></div>
                  </div>
                </button>
              );
            })}
          </div>
        </>
      )}
      </>}

      {tab === 'bills' && <BillsTab world={world} uid={uid} today={today} />}

      {tab === 'goals' && <>
      {/* ─── the savings ─── */}
      <div className="section-title">{t.bank.savings}</div>
      <SavingsCard world={world} uid={uid} onUpdate={() => { sfx.tap(); setSavingsOpen(true); }} onEdit={(x) => { sfx.tap(); setEditingSnap(x); }} />
      <GoalsTab world={world} uid={uid} today={today} />
      </>}

      {adding && <AddMoney kind={adding} day={day} onClose={() => setAdding(null)} />}
      {editing && <AddMoney kind={editing.kind} day={editing.day} entry={editing} onClose={() => setEditing(null)} />}
      {goalOpen && <GoalSheet onClose={() => setGoalOpen(false)} />}
      {savingsOpen && <UpdateBalance onClose={() => setSavingsOpen(false)} />}
      {editingSnap && <UpdateBalance snap={editingSnap} onClose={() => setEditingSnap(null)} />}
      {catsOpen && <CategoriesSheet onClose={() => setCatsOpen(false)} />}
    </div>
  );
}

/** One column per day: what was left over that day (up) or overspent (down). Tap a day to open it. */
function DailyChart({ days, selected, today, onPick }: { days: { day: string; saved: number; logged: boolean }[]; selected: string; today: string; onPick: (d: string) => void }) {
  const t = useT();
  const max = Math.max(1, ...days.map((d) => Math.abs(d.saved)));
  const H = 64; // px each side of the zero line
  const sel = days.find((d) => d.day === selected);
  return (
    <div className="daily-chart">
      <div className="chart-head">
        <span className="hud dim" style={{ fontSize: 12 }}>{t.bank.leftEachDay}</span>
        <span className="legend hud"><span className="dot" style={{ background: SAVED_COLOR }} />{t.bank.saved} <span className="dot" style={{ background: OVERSPENT_COLOR, marginLeft: 10 }} />{t.bank.overspent}</span>
      </div>
      {sel?.logged && (
        <div className="chart-readout hud">
          {Number(sel.day.slice(8))} · {sel.saved >= 0 ? t.bank.readoutLeft : t.bank.readoutOver} <b className="tnum">{formatMoney(Math.abs(sel.saved))}</b>
        </div>
      )}
      <div className="chart-plot" role="img" aria-label={t.bank.chartAria} style={{ height: H * 2 }}>
        <div className="chart-zero" style={{ top: H }} />
        {days.map((d) => {
          const h = d.logged ? Math.max(2, (Math.abs(d.saved) / max) * (H - 4)) : 0;
          const future = d.day > today;
          return (
            <button key={d.day} className={`chart-col ${d.day === selected ? 'sel' : ''}`} disabled={future}
              aria-label={`${d.day}: ${d.logged ? fill(d.saved >= 0 ? t.bank.colLeft : t.bank.colOver, { amt: formatMoney(Math.abs(d.saved)) }) : t.bank.nothingLogged}`}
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
        <summary className="hud dim">{t.bank.showTable}</summary>
        <table>
          <thead><tr><th>{t.calendar.day}</th><th>{t.bank.thAmount}</th></tr></thead>
          <tbody>{days.filter((d) => d.logged).map((d) => <tr key={d.day}><td>{d.day}</td><td className="tnum">{formatMoney(d.saved)}</td></tr>)}</tbody>
        </table>
      </details>
    </div>
  );
}

function AddMoney({ kind: initial, day: initialDay, entry, onClose }: { kind: MoneyKind; day: string; entry?: MoneyEntry; onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const [kind, setKind] = useState<MoneyKind>(initial);
  const [amount, setAmount] = useState(entry ? String(entry.amount) : '');
  const [category, setCategory] = useState(entry?.category ?? (initial === 'made' ? 'salary' : 'food'));
  const [note, setNote] = useState(entry?.note ?? '');
  const [day, setDay] = useState(initialDay);
  const [scope, setScope] = useState<MoneyScope>(entry ? scopeOf(entry) : 'personal');
  const [onlyMe, setOnlyMe] = useState(!!entry?.private);
  const [newCat, setNewCat] = useState(false);
  const own = s.world?.categories ?? [];
  // an archived category stays offered on an entry that already uses it
  const cats = categoriesFor(kind, own).concat(own.filter((c) => c.archived && c.kind === kind && c.id === entry?.category).map((c) => ({ id: c.id, label: c.label, icon: c.icon })));
  const value = Number(amount);
  const valid = value > 0 && value < 10_000_000;
  const [busy, guard] = useBusy();
  const save = () => guard(async () => {
    if (!valid) return;
    const e = { kind, amount: Math.round(value * 100) / 100, category, note: note.trim(), day, scope, private: scope === 'personal' && onlyMe };
    const ok = entry
      ? await s.run(async () => { await backend.updateMoney(entry.id, e); return true; }, t.bank.entryUpdated)
      : await s.run(async () => { await backend.addMoney(e); return true; }, fill(kind === 'made' ? t.bank.madeLogged : t.bank.spentLogged, { amt: formatMoney(value) }));
    if (ok) { if (!entry) sfx.cash(); onClose(); }
  });
  const remove = () => guard(async () => {
    if (!entry || !(await confirmAsk({ title: fill(t.calendar.deleteTitle, { title: entry.note || categoryLabel(entry.kind, entry.category, own) }), body: fill(t.bank.deleteEntryBody, { amt: formatMoney(entry.amount), day: prettyDay(entry.day, dayKey(Date.now())) }), ok: t.common.delete }))) return;
    const ok = await s.run(async () => { await backend.deleteMoney(entry.id); return true; }, t.bank.entryDeleted);
    if (ok) onClose();
  });
  return (
    <Sheet onClose={onClose} accent={kind === 'made' ? SAVED_COLOR : OVERSPENT_COLOR}>
      <div className="sheet-body">
        <div className="seg">
          <button className={`seg-btn hud ${kind === 'made' ? 'on' : ''}`} onClick={() => { setKind('made'); setCategory('salary'); }}>{t.bank.iMade}</button>
          <button className={`seg-btn hud ${kind === 'spent' ? 'on' : ''}`} onClick={() => { setKind('spent'); setCategory('food'); }}>{t.bank.iSpent}</button>
        </div>
        <div className="amount-wrap">
          <span className="display">$</span>
          <input className="amount-input display" data-autofocus inputMode="decimal" placeholder="0" value={amount}
            onChange={(e) => setAmount(amountInput(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </div>
        <div className="field"><label>{t.finance.whoseMoney}</label>
          <div className="seg" role="radiogroup" aria-label={t.finance.whoseMoney}>
            {(['personal', 'shared'] as const).map((k) => (
              <button key={k} role="radio" aria-checked={scope === k} className={`seg-btn hud ${scope === k ? 'on' : ''}`} onClick={() => setScope(k)}>{k === 'shared' ? t.finance.shared : t.finance.mine}</button>
            ))}
          </div>
        </div>
        {scope === 'personal' && s.partner && (
          <button className="toggle-row only-me" style={{ marginTop: 10, width: '100%', textAlign: 'left' }} role="switch" aria-checked={onlyMe} onClick={() => setOnlyMe(!onlyMe)}>
            <Icon name="lock" />
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.finance.onlyMe}</div><div className="dim" style={{ fontSize: 13 }}>{fill(onlyMe ? t.finance.onlyMeOn : t.finance.onlyMeOff, { name: s.partner.name })}</div></div>
            <span className={`toggle ${onlyMe ? 'on' : ''}`} />
          </button>
        )}
        <div className="field"><label>{kind === 'made' ? t.bank.from : t.bank.on}</label>
          <div className="chips">
            {cats.map((c) => <button key={c.id} className={`chip ${category === c.id ? 'on' : ''}`} onClick={() => setCategory(c.id)}><Icon name={c.icon} size={15} /> {c.label}</button>)}
            <button className="chip ghost" onClick={() => setNewCat(true)}><Icon name="plus" size={15} /> {t.finance.newCategory}</button>
          </div>
        </div>
        {newCat && <CategoryEdit kind={kind} cat={null} onClose={() => setNewCat(false)} onCreated={setCategory} />}
        <div className="row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
          <div className="field grow"><label>{t.calendar.note}</label><input className="input" maxLength={60} placeholder={kind === 'made' ? t.bank.notePhMade : t.bank.notePhSpent} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="field" style={{ width: 150 }}><label>{t.calendar.day}</label><input className="input" type="date" max={dayKey(Date.now())} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></div>
        </div>
        {entry ? (
          <div className="sheet-actions">
            <button className="btn bad" disabled={busy} onClick={remove}><Icon name="trash" size={16} /> {t.common.delete}</button>
            <button className={`btn grow ${kind}`} disabled={!valid || busy} onClick={save}>{t.bank.saveChanges}</button>
          </div>
        ) : (
          <button className={`btn block ${kind}`} style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>{fill(t.bank.log, { amt: valid ? formatMoney(value) : '' }).trim()}</button>
        )}
      </div>
    </Sheet>
  );
}

function GoalSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const [goal, setGoal] = useState(String(s.world?.crew.monthly_goal ?? 1000));
  return (
    <Sheet onClose={onClose} accent={SAVED_COLOR}>
      <div className="sheet-body">
        <div className="display" style={{ fontSize: 28 }}>{t.bank.monthlyGoalTitle}</div>
        <p className="dim" style={{ marginTop: 4 }}>{t.bank.monthlyGoalHint}</p>
        <div className="chips" style={{ marginBottom: 10 }}>{[500, 1000, 1500, 2500].map((g) => <button key={g} className={`chip ${goal === String(g) ? 'on' : ''}`} onClick={() => setGoal(String(g))}>{formatMoney(g)}</button>)}</div>
        <input className="input" inputMode="decimal" value={goal} onChange={(e) => setGoal(amountInput(e.target.value))} />
        <div className="row" style={{ marginTop: 14 }}>
          <button className="btn ghost" onClick={async () => { await s.run(() => backend.updateCrew({ monthly_goal: null }), t.bank.goalRemoved); onClose(); }}>{t.bank.remove}</button>
          <button className="btn primary grow" disabled={!(Number(goal) > 0)} onClick={async () => { await s.run(() => backend.updateCrew({ monthly_goal: Number(goal) }), t.bank.goalSaved); onClose(); }}>{t.bank.saveGoal}</button>
        </div>
      </div>
    </Sheet>
  );
}

/** Real money already put away: latest balance per account (Joint + each of you), how it grew, and the big goal. */
function SavingsCard({ world, uid, onUpdate, onEdit }: { world: World; uid: string; onUpdate: () => void; onEdit: (x: SavingsSnapshot) => void }) {
  const t = useT();
  const snaps = world.savings;
  const { total, change, since, asOf, baselineOnly } = savingsChange(snaps);
  const history = useMemo(() => savingsHistory(snaps), [snaps]);
  const accounts = [...latestByAccount(snaps).values()].sort((a, b) => (a.owner ? 1 : 0) - (b.owner ? 1 : 0));
  const deltas = useMemo(() => new Map(accountChanges(snaps).map((c) => [c.snap.id, c.delta])), [snaps]);
  const recent = [...snaps].sort((a, b) => (a.day !== b.day ? b.day.localeCompare(a.day) : b.created_at.localeCompare(a.created_at))).slice(0, 8);
  return (
    <div className="card savings-card">
      <div className="row" style={{ alignItems: 'flex-end' }}>
        <div className="grow">
          <div className="label">{t.bank.total}</div>
          <div className="display money-hero savings-total tnum">{formatMoney(total)}</div>
          {change != null && since && (
            <div className={`hud savings-change ${change > 0 ? 'up' : change < 0 ? 'down' : ''}`}>
              {fill(t.bank.since, { amt: (change > 0 ? '+' : change < 0 ? '−' : '±') + formatMoney(Math.abs(change)), day: shortDay(since) })}
            </div>
          )}
          {baselineOnly && asOf && <div className="hud savings-change dim">{fill(t.bank.startingAsOf, { day: shortDay(asOf) })}</div>}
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

      <button className="btn block" style={{ marginTop: 14, background: SAVED_COLOR, color: '#fff' }} onClick={onUpdate}><Icon name="piggy" size={18} /> {t.bank.updateBalance}</button>

      {recent.length > 0 && (
        <details className="savings-history">
          <summary className="hud dim">{t.bank.balanceUpdates}</summary>
          <div className="col" style={{ gap: 6, marginTop: 8 }}>
            {recent.map((x) => {
              const mine = x.user_id === uid;
              return (
                <button key={x.id} className="entry-row" disabled={!mine} aria-label={mine ? fill(t.bank.changeUpdateAria, { acc: accountLabel(x.owner, world) }) : undefined}
                  onClick={() => mine && onEdit(x)}>
                  <div className="grow" style={{ textAlign: 'left' }}>
                    <div style={{ fontWeight: 600 }}>{accountLabel(x.owner, world)}{x.note ? ` · ${x.note}` : ''}</div>
                    <div className="dim hud" style={{ fontSize: 12 }}>{fmtDate(x.day, { month: 'short', day: 'numeric', year: 'numeric' })}{deltas.get(x.id) == null ? ` · ${t.bank.startingBalance}` : ''}</div>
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
    <svg className="sparkline" width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={tr().bank.sparkAria}>
      <polyline points={`0,${H} ${line} ${W},${H}`} fill="rgba(47,168,208,0.15)" stroke="none" />
      <polyline points={line} fill="none" stroke={SAVED_COLOR} strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={lx} cy={ly} r={3.5} fill={SAVED_COLOR} />
    </svg>
  );
}

function UpdateBalance({ snap, onClose }: { snap?: SavingsSnapshot; onClose: () => void }) {
  const t = useT();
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
      ? await s.run(async () => { await backend.updateSavings(snap.id, { day, balance, note: note.trim() }); return true; }, t.bank.updateChanged)
      : await s.run(async () => { await backend.addSavings({ owner, day, balance, note: note.trim() }); return true; }, fill(t.bank.balanceUpdated, { acc: accountLabel(owner, world) }));
    if (ok) { if (!snap) sfx.cash(); onClose(); }
  });
  const remove = () => guard(async () => {
    if (!snap || !(await confirmAsk({ title: fill(t.bank.deleteSnapTitle, { acc: accountLabel(snap.owner, world), day: shortDay(snap.day) }), body: t.bank.deleteSnapBody, ok: t.common.delete }))) return;
    const ok = await s.run(async () => { await backend.deleteSavings(snap.id); return true; }, t.bank.snapDeleted);
    if (ok) onClose();
  });
  const accounts: (string | null)[] = [null, ...world.profiles.map((p) => p.id)];
  return (
    <Sheet onClose={onClose} accent={SAVED_COLOR}>
      <div className="sheet-body savings-sheet">
        <div className="display" style={{ fontSize: 28 }}>{snap ? fill(t.bank.changeTitle, { acc: accountLabel(snap.owner, world) }) : t.bank.updateBalance}</div>
        <p className="dim" style={{ marginTop: 4 }}>{snap ? t.bank.changeHint : t.bank.updateHint}</p>
        {!snap && (
          <div className="chips" style={{ marginTop: 10 }}>
            {accounts.map((o) => <button key={o ?? 'joint'} className={`chip ${owner === o ? 'on' : ''}`} onClick={() => setOwner(o)}>{accountLabel(o, world)}</button>)}
          </div>
        )}
        <div className="amount-wrap">
          <span className="display">$</span>
          <input className="amount-input display" data-autofocus inputMode="decimal" placeholder={current != null ? String(current) : '0'} value={amount}
            onChange={(e) => setAmount(amountInput(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </div>
        {current == null && <div className="hud dim center" style={{ fontSize: 12 }}>{t.bank.firstBalance}</div>}
        {current != null && <div className="hud dim center" style={{ fontSize: 12 }}>{fill(t.bank.lastTime, { amt: formatMoney(current) })}{valid ? ` · ${value - current >= 0 ? '+' : '−'}${formatMoney(Math.abs(value - current))}` : ''}</div>}
        <div className="row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
          <div className="field grow"><label>{t.calendar.note}</label><input className="input" maxLength={60} placeholder={t.bank.notePhSavings} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="field" style={{ width: 150 }}><label>{t.bank.asOf}</label><input className="input" type="date" max={dayKey(Date.now())} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></div>
        </div>
        {snap ? (
          <div className="sheet-actions">
            <button className="btn bad" disabled={busy} onClick={remove}><Icon name="trash" size={16} /> {t.common.delete}</button>
            <button className="btn grow primary" disabled={!valid || busy} onClick={save}>{t.bank.saveChanges}</button>
          </div>
        ) : (
          <button className="btn block primary" style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>{fill(t.bank.saveAmt, { amt: valid ? formatMoney(value) : '' }).trim()}</button>
        )}
      </div>
    </Sheet>
  );
}
