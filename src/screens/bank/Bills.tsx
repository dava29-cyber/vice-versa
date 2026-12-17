// Bills and expected income that repeat: what is late, what comes in the next 30 days, and the list itself.
// Amounts shown before settling are estimates (≈); settling logs the real amount as an entry of that day.
import { useMemo, useState } from 'react';
import { useStore } from '../../store';
import { backend } from '../../backend';
import { Icon } from '../../components/Icon';
import { Sheet } from '../../components/Sheet';
import { Group } from '../../components/ui';
import { confirmAsk } from '../../components/Confirm';
import { useBusy } from '../../lib/useBusy';
import { sfx } from '../../lib/sound';
import { fill, useT } from '../../i18n';
import { categoriesFor, nextDue, openDues, type DueItem } from '../../game/finance';
import { amountInput, categoryLabel, formatMoney } from '../../game/money';
import { dayKey } from '../../game/stats';
import { CADENCES, type Cadence, type MoneyKind, type Recurring, type World } from '../../game/types';
import { OVERSPENT_COLOR, OwnerTag, SAVED_COLOR, WhoseChips, dueLabel, shortDay } from './common';

export function BillsTab({ world, uid, today }: { world: World; uid: string; today: string }) {
  const t = useT();
  const [settling, setSettling] = useState<DueItem | null>(null);
  const [editing, setEditing] = useState<Recurring | MoneyKind | null>(null);
  const dues = useMemo(() => openDues(world.recurring, today, 30), [world.recurring, today]);
  const late = dues.filter((d) => d.late), coming = dues.filter((d) => !d.late);
  const sum = (kind: MoneyKind) => coming.filter((d) => d.recurring.kind === kind).reduce((s, d) => s + Number(d.recurring.amount), 0);
  const bills = world.recurring.filter((r) => r.kind === 'spent');
  const incomes = world.recurring.filter((r) => r.kind === 'made');
  const s = useStore();
  const [busy, guard] = useBusy();
  const skip = (d: DueItem) => guard(async () => {
    if (!(await confirmAsk({ title: fill(t.finance.skipTitle, { name: d.recurring.name, day: shortDay(d.due) }), body: t.finance.skipBody, ok: t.finance.skip }))) return;
    await s.run(() => backend.settleRecurring(d.recurring.id, d.due, null, today), fill(t.finance.skipped, { name: d.recurring.name }));
  });
  const mayAct = (r: Recurring) => r.owner == null || r.owner === uid;
  // one line per bill: tap your own (or a shared) one to pay or receive it, or skip it this time
  const row = (d: DueItem) => {
    const can = d.first && mayAct(d.recurring);
    const body = (
      <>
        <span className={`due-icon ${d.recurring.kind}`}><Icon name={d.recurring.kind === 'made' ? 'cash' : 'receipt'} size={18} /></span>
        <span className="row-main">
          <span className="row-title due-name">{d.recurring.name}</span>
          <span className="row-detail due-when">
            <OwnerTag owner={d.recurring.owner} world={world} uid={uid} /> {dueLabel(d.due, today)}{!d.first && <> · {t.finance.afterPrevious}</>}
          </span>
        </span>
        <span className={`due-amt tnum ${d.recurring.kind}`}>{fill(t.finance.estimate, { amt: formatMoney(d.recurring.amount) })}</span>
        {can && <Icon name="chevron" size={18} className="row-chev" />}
      </>
    );
    const cls = `row-item due-row ${d.late ? 'late' : ''} ${d.first ? '' : 'later'}`;
    return can
      ? <button key={d.recurring.id + d.due} className={cls} disabled={busy} aria-label={`${d.recurring.kind === 'made' ? t.finance.received : t.finance.paid}: ${d.recurring.name}`} onClick={() => { sfx.tap(); setSettling(d); }}>{body}</button>
      : <div key={d.recurring.id + d.due} className={cls}>{body}</div>;
  };
  const [allOpen, setAllOpen] = useState(false);
  return (
    <>
      <div className="card bills-summary">
        {coming.length > 0 && (
          <div className="row bills-totals">
            <div><div className="label">{t.finance.expectedOut}</div><div className="display tnum bills-total">≈ {formatMoney(sum('spent'))}</div></div>
            <div><div className="label">{t.finance.expectedIn}</div><div className="display tnum bills-total">≈ {formatMoney(sum('made'))}</div></div>
          </div>
        )}
        <p className="bills-hint">{t.finance.billsHint} {t.finance.upcomingNote}</p>
        <div className="row money-actions">
          <button className="btn spent grow" onClick={() => setEditing('spent')}><Icon name="plus" size={16} /> {t.finance.addBill}</button>
          <button className="btn made grow" onClick={() => setEditing('made')}><Icon name="plus" size={16} /> {t.finance.addIncome}</button>
        </div>
      </div>

      {late.length > 0 && <Group className="dues late-group" label={<><Icon name="alert" size={14} /> {t.finance.late}</>}>{late.map(row)}</Group>}
      {coming.length
        ? <Group className="dues" label={t.finance.upcoming}>{coming.map(row)}</Group>
        : <Group className="dues" label={t.finance.upcoming}><div className="row-item dim">{t.finance.nothingDue}</div></Group>}

      <button className="repeat-toggle" aria-expanded={allOpen} onClick={() => { sfx.tap(); setAllOpen(!allOpen); }}>
        <span className="hud">{t.finance.repeating}</span>
        <span className="hud dim">{bills.length + incomes.length}</span>
        <Icon name="chevron" size={16} className="repeat-chev" />
      </button>
      {allOpen && <>
        <RepeatList title={t.finance.billsList} empty={t.finance.noBills} list={bills} world={world} uid={uid} onEdit={setEditing} />
        <RepeatList title={t.finance.incomeList} empty={t.finance.noIncome} list={incomes} world={world} uid={uid} onEdit={setEditing} />
      </>}

      {settling && <SettleSheet item={settling} today={today} onClose={() => setSettling(null)} onSkip={() => { const d = settling; setSettling(null); skip(d); }} />}
      {editing && <RecurringSheet r={typeof editing === 'string' ? null : editing} kind={typeof editing === 'string' ? editing : editing.kind} uid={uid} today={today} onClose={() => setEditing(null)} />}
    </>
  );
}

function RepeatList({ title, empty, list, world, uid, onEdit }: { title: string; empty: string; list: Recurring[]; world: World; uid: string; onEdit: (r: Recurring) => void }) {
  const t = useT();
  return (
    <Group label={title} className="repeat-card">
      {list.length === 0 && <div className="row-item dim">{empty}</div>}
      {list.map((r) => {
        const next = nextDue(r);
        const mine = r.owner == null || r.owner === uid;
        return (
          <button key={r.id} className="row-item repeat-row" disabled={!mine} onClick={() => onEdit(r)}>
            <span className="row-main">
              <span className="row-title">{r.name} <OwnerTag owner={r.owner} world={world} uid={uid} /></span>
              <span className="row-detail">
                {t.finance.cadence[r.cadence]} · {next ? fill(t.finance.nextOn, { day: shortDay(next) }) : t.finance.ended} · {categoryLabel(r.kind, r.category, world.categories)}
              </span>
            </span>
            <span className={`due-amt tnum ${r.kind}`}>≈ {formatMoney(r.amount)}</span>
            {mine && <Icon name="chevron" size={18} className="row-chev" />}
          </button>
        );
      })}
    </Group>
  );
}

function SettleSheet({ item, today, onClose, onSkip }: { item: DueItem; today: string; onClose: () => void; onSkip: () => void }) {
  const t = useT();
  const s = useStore();
  const r = item.recurring;
  const [amount, setAmount] = useState(String(r.amount));
  const [day, setDay] = useState(item.due < today ? today : item.due > today ? today : item.due);
  const [note, setNote] = useState('');
  const [busy, guard] = useBusy();
  const value = Number(amount);
  const valid = value > 0 && value < 1_000_000_000;
  const made = r.kind === 'made';
  const save = () => guard(async () => {
    if (!valid) return;
    const amt = Math.round(value * 100) / 100;
    const ok = await s.run(async () => { await backend.settleRecurring(r.id, item.due, amt, day, note.trim()); return true; }, fill(t.finance.settled, { name: r.name, amt: formatMoney(amt) }));
    if (ok) { sfx.cash(); onClose(); }
  });
  return (
    <Sheet onClose={onClose} accent={made ? SAVED_COLOR : OVERSPENT_COLOR}>
      <div className="sheet-body settle-sheet">
        <div className="display" style={{ fontSize: 28 }}>{fill(made ? t.finance.settleTitleReceived : t.finance.settleTitlePaid, { name: r.name })}</div>
        <p className="dim" style={{ marginTop: 4 }}>{fill(t.finance.due, { day: dueLabel(item.due, today) })} · {t.finance.settleHint}</p>
        <div className="amount-wrap">
          <span className="display">$</span>
          <input className="amount-input display" data-autofocus inputMode="decimal" value={amount} onChange={(e) => setAmount(amountInput(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </div>
        <div className="row" style={{ marginTop: 12, alignItems: 'flex-end' }}>
          <div className="field grow"><label>{t.calendar.note}</label><input className="input" maxLength={60} placeholder={r.name} value={note} onChange={(e) => setNote(e.target.value)} /></div>
          <div className="field" style={{ width: 150 }}><label>{made ? t.finance.receivedOn : t.finance.paidOn}</label><input className="input" type="date" max={dayKey(Date.now())} value={day} onChange={(e) => e.target.value && setDay(e.target.value)} /></div>
        </div>
        <button className={`btn block ${r.kind}`} style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>{fill(t.finance.settleBtn, { amt: valid ? formatMoney(value) : '' }).trim()}</button>
        <button className="btn ghost block settle-skip" style={{ marginTop: 8 }} disabled={busy} onClick={onSkip}>{t.finance.skip}</button>
      </div>
    </Sheet>
  );
}

function RecurringSheet({ r, kind: initialKind, uid, today, onClose }: { r: Recurring | null; kind: MoneyKind; uid: string; today: string; onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const world = s.world!;
  const [kind, setKind] = useState<MoneyKind>(r?.kind ?? initialKind);
  const [owner, setOwner] = useState<string | null>(r ? r.owner : initialKind === 'made' ? uid : null);
  const [name, setName] = useState(r?.name ?? '');
  const [amount, setAmount] = useState(r ? String(r.amount) : '');
  const [category, setCategory] = useState(r?.category ?? (initialKind === 'made' ? 'salary' : 'rent'));
  const [cadence, setCadence] = useState<Cadence>(r?.cadence ?? 'monthly');
  const [firstDue, setFirstDue] = useState(r ? (nextDue(r) ?? r.first_due) : today);
  const [endDay, setEndDay] = useState(r?.end_day ?? '');
  const [remind, setRemind] = useState(r?.remind ?? true);
  const [busy, guard] = useBusy();
  const value = Number(amount);
  const valid = name.trim().length > 0 && value > 0 && value < 1_000_000_000 && !!firstDue && (!endDay || endDay >= firstDue);
  const cats = categoriesFor(kind, world.categories);
  const save = () => guard(async () => {
    if (!valid) return;
    const amt = Math.round(value * 100) / 100;
    // editing keeps the schedule's history: a changed next date starts the schedule again from there
    const schedule = r && (firstDue !== (nextDue(r) ?? r.first_due) || cadence !== r.cadence) ? { first_due: firstDue } : r ? {} : { first_due: firstDue };
    const ok = await s.run(async () => {
      if (r) await backend.updateRecurring(r.id, { name: name.trim(), amount: amt, category, cadence, end_day: endDay || null, remind, kind, ...schedule });
      else await backend.addRecurring({ owner, kind, name: name.trim(), amount: amt, category, cadence, first_due: firstDue, end_day: endDay || null, remind });
      return true;
    }, fill(t.finance.repeatingSaved, { name: name.trim() }));
    if (ok) onClose();
  });
  const remove = () => guard(async () => {
    if (!r || !(await confirmAsk({ title: fill(t.calendar.deleteTitle, { title: r.name }), body: t.finance.deleteRepeatingBody, ok: t.common.delete }))) return;
    const ok = await s.run(async () => { await backend.deleteRecurring(r.id); return true; }, fill(t.finance.repeatingRemoved, { name: r.name }));
    if (ok) onClose();
  });
  return (
    <Sheet onClose={onClose} accent={kind === 'made' ? SAVED_COLOR : OVERSPENT_COLOR}>
      <div className="sheet-body recurring-sheet">
        <div className="seg">
          <button className={`seg-btn hud ${kind === 'spent' ? 'on' : ''}`} onClick={() => { setKind('spent'); setCategory('rent'); }}>{t.finance.kindBill}</button>
          <button className={`seg-btn hud ${kind === 'made' ? 'on' : ''}`} onClick={() => { setKind('made'); setCategory('salary'); }}>{t.finance.kindIncome}</button>
        </div>
        {!r && <div className="field" style={{ marginTop: 12 }}><label>{t.finance.whoseMoney}</label><WhoseChips value={owner} onChange={setOwner} uid={uid} /></div>}
        <div className="field" style={{ marginTop: r ? 12 : 0 }}><label>{t.finance.name}</label>
          <input className="input" data-autofocus maxLength={60} placeholder={kind === 'made' ? t.finance.namePhIncome : t.finance.namePhBill} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field"><label>{t.finance.amountEst}</label>
          <div className="amount-wrap" style={{ marginTop: 0 }}>
            <span className="display">$</span>
            <input className="amount-input display" inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(amountInput(e.target.value))} />
          </div>
        </div>
        <div className="field"><label>{t.finance.repeats}</label>
          <div className="seg">{CADENCES.map((c) => <button key={c} className={`seg-btn hud ${cadence === c ? 'on' : ''}`} onClick={() => setCadence(c)}>{t.finance.cadence[c]}</button>)}</div>
        </div>
        <div className="row" style={{ alignItems: 'flex-end' }}>
          <div className="field grow"><label>{t.finance.firstDue}</label><input className="input" type="date" value={firstDue} onChange={(e) => e.target.value && setFirstDue(e.target.value)} /></div>
          <div className="field grow"><label>{t.finance.endsOn}</label><input className="input" type="date" min={firstDue} value={endDay} onChange={(e) => setEndDay(e.target.value)} /></div>
        </div>
        <div className="field"><label>{t.bank.on}</label>
          <div className="chips">{cats.map((c) => <button key={c.id} className={`chip ${category === c.id ? 'on' : ''}`} onClick={() => setCategory(c.id)}><Icon name={c.icon} size={15} /> {c.label}</button>)}</div>
        </div>
        <button className="toggle-row" style={{ marginTop: 12, width: '100%', textAlign: 'left' }} role="switch" aria-checked={remind} onClick={() => setRemind(!remind)}>
          <Icon name="bell" />
          <div className="grow"><div style={{ fontWeight: 600 }}>{t.finance.remind}</div><div className="dim" style={{ fontSize: 14 }}>{t.finance.remindHint}</div></div>
          <span className={`toggle ${remind ? 'on' : ''}`} />
        </button>
        {r ? (
          <div className="sheet-actions">
            <button className="btn bad" disabled={busy} onClick={remove}><Icon name="trash" size={16} /> {t.common.delete}</button>
            <button className="btn grow primary" disabled={!valid || busy} onClick={save}>{t.bank.saveChanges}</button>
          </div>
        ) : (
          <button className={`btn block ${kind}`} style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>{t.finance.saveRepeating}</button>
        )}
      </div>
    </Sheet>
  );
}
