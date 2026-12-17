// The Month tab's planning parts: budgets (real spending against a limit, bills still due shown apart),
// six months compared, spending by category against last month, and the couple's own categories.
import { useMemo, useState } from 'react';
import { useStore } from '../../store';
import { backend } from '../../backend';
import { Icon, CATEGORY_ICONS } from '../../components/Icon';
import { Sheet } from '../../components/Sheet';
import { useBusy } from '../../lib/useBusy';
import { fill, useT } from '../../i18n';
import { fmtDate } from '../../i18n/format';
import { budgetStatus, categoriesFor, categoryChange, monthSeries, ownedInView, type BudgetStatus, type MoneyView } from '../../game/finance';
import { amountInput, categoryLabel, formatMoney, formatMoneyCompact, monthLabel } from '../../game/money';
import type { Budget, MoneyCategoryRow, MoneyKind, World } from '../../game/types';
import { OVERSPENT_COLOR, OwnerTag, SAVED_COLOR, WhoseChips } from './common';

export function Budgets({ world, month, view, today, uid }: { world: World; month: string; view: MoneyView; today: string; uid: string }) {
  const t = useT();
  const [editing, setEditing] = useState<Budget | 'new' | null>(null);
  const list = useMemo(() => budgetStatus(world, month, today).filter((b) => ownedInView(b.budget.owner, view)), [world, month, today, view]);
  return (
    <>
      <div className="section-title row" style={{ justifyContent: 'space-between' }}>
        <span>{t.finance.budgets}</span>
        <button className="btn sm ghost" onClick={() => setEditing('new')}><Icon name="plus" size={15} /> {t.finance.addBudget}</button>
      </div>
      {list.length === 0 ? (
        <div className="card empty-card dim">{t.finance.budgetsHint}</div>
      ) : (
        <div className="card budgets-card">
          {list.map((b) => <BudgetRow key={b.budget.id} s={b} world={world} uid={uid} onEdit={() => setEditing(b.budget)} />)}
        </div>
      )}
      {editing && <BudgetSheet budget={editing === 'new' ? null : editing} uid={uid} onClose={() => setEditing(null)} />}
    </>
  );
}

function BudgetRow({ s, world, uid, onEdit }: { s: BudgetStatus; world: World; uid: string; onEdit: () => void }) {
  const t = useT();
  const b = s.budget;
  const amount = Number(b.amount);
  const label = b.category == null ? t.finance.everything : categoryLabel('spent', b.category, world.categories);
  const mayEdit = b.owner == null || b.owner === uid;
  const spentPct = Math.min(1, s.spent / amount) * 100;
  const plannedPct = Math.max(0, Math.min(1, (s.spent + s.planned) / amount) * 100 - spentPct);
  return (
    <button className="budget-row" disabled={!mayEdit} onClick={onEdit} aria-label={`${label}: ${fill(t.finance.budgetOf, { spent: formatMoney(s.spent), amt: formatMoney(amount) })}`}>
      <div className="row" style={{ gap: 8 }}>
        <span className="grow budget-name">{label}</span>
        <OwnerTag owner={b.owner} world={world} uid={uid} />
      </div>
      <div className="budget-bar" aria-hidden>
        <span className="spent" style={{ width: `${spentPct}%`, background: s.over ? OVERSPENT_COLOR : SAVED_COLOR }} />
        {s.planned > 0 && <span className="planned" style={{ width: `${plannedPct}%` }} />}
      </div>
      <div className="row hud dim budget-line">
        <span className="tnum">{fill(t.finance.budgetOf, { spent: formatMoney(s.spent), amt: formatMoney(amount) })}</span>
        <span className={`tnum ${s.over ? 'bad-text' : ''}`}>{s.over ? fill(t.finance.budgetOver, { amt: formatMoney(s.spent - amount) }) : fill(t.finance.budgetLeft, { amt: formatMoney(s.left) })}</span>
      </div>
      {s.planned > 0 && (
        <div className={`hud budget-planned ${s.projectedOver && !s.over ? 'warn' : ''}`}>
          {fill(t.finance.budgetPlanned, { amt: formatMoney(s.planned) })}{s.projectedOver && !s.over ? ` · ${t.finance.budgetWillOver}` : ''}
        </div>
      )}
    </button>
  );
}

function BudgetSheet({ budget, uid, onClose }: { budget: Budget | null; uid: string; onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const world = s.world!;
  const [owner, setOwner] = useState<string | null>(budget ? budget.owner : null);
  const [category, setCategory] = useState<string | null>(budget ? budget.category : null);
  const [amount, setAmount] = useState(budget ? String(budget.amount) : '');
  const [busy, guard] = useBusy();
  const value = Number(amount);
  const valid = value > 0 && value < 1_000_000_000;
  const cats = categoriesFor('spent', world.categories);
  const save = () => guard(async () => {
    if (!valid) return;
    const ok = budget
      ? await s.run(async () => { await backend.setBudget({ owner: budget.owner, category: budget.category, amount: Math.round(value * 100) / 100 }); return true; }, t.finance.budgetSaved)
      : await s.run(async () => { await backend.setBudget({ owner, category, amount: Math.round(value * 100) / 100 }); return true; }, t.finance.budgetSaved);
    if (ok) onClose();
  });
  const remove = () => guard(async () => {
    if (!budget) return;
    const ok = await s.run(async () => { await backend.deleteBudget(budget.id); return true; }, t.finance.budgetRemoved);
    if (ok) onClose();
  });
  return (
    <Sheet onClose={onClose} accent={SAVED_COLOR}>
      <div className="sheet-body budget-sheet">
        <div className="display" style={{ fontSize: 28 }}>{budget ? t.finance.budgetTitleEdit : t.finance.budgetTitleNew}</div>
        <p className="dim" style={{ marginTop: 4 }}>{t.finance.budgetsHint}</p>
        {budget ? (
          <div className="hud" style={{ marginTop: 10 }}>
            {budget.category == null ? t.finance.everything : categoryLabel('spent', budget.category, world.categories)} · <OwnerTag owner={budget.owner} world={world} uid={uid} />
          </div>
        ) : (
          <>
            <div className="field" style={{ marginTop: 10 }}><label>{t.finance.whoseMoney}</label><WhoseChips value={owner} onChange={setOwner} uid={uid} /></div>
            <div className="field"><label>{t.finance.budgetFor}</label>
              <div className="chips">
                <button className={`chip ${category == null ? 'on' : ''}`} onClick={() => setCategory(null)}><Icon name="wallet" size={15} /> {t.finance.everything}</button>
                {cats.map((c) => <button key={c.id} className={`chip ${category === c.id ? 'on' : ''}`} onClick={() => setCategory(c.id)}><Icon name={c.icon} size={15} /> {c.label}</button>)}
              </div>
            </div>
          </>
        )}
        <div className="field"><label>{t.finance.budgetLimit}</label>
          <div className="amount-wrap" style={{ marginTop: 0 }}>
            <span className="display">$</span>
            <input className="amount-input display" data-autofocus inputMode="decimal" placeholder="0" value={amount} onChange={(e) => setAmount(amountInput(e.target.value))} onKeyDown={(e) => e.key === 'Enter' && save()} />
          </div>
        </div>
        {budget ? (
          <div className="sheet-actions">
            <button className="btn bad" disabled={busy} onClick={remove}><Icon name="trash" size={16} /> {t.common.delete}</button>
            <button className="btn grow primary" disabled={!valid || busy} onClick={save}>{t.bank.saveChanges}</button>
          </div>
        ) : (
          <button className="btn block primary" style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>{t.finance.addBudget}</button>
        )}
      </div>
    </Sheet>
  );
}

/** Income and spending for the last six months, side by side, with a table for screen readers. */
export function MonthsCompared({ world, month, view }: { world: World; month: string; view: MoneyView }) {
  const t = useT();
  const series = useMemo(() => monthSeries(world, month, view, 6), [world, month, view]);
  const changes = useMemo(() => categoryChange(world, month, view).slice(0, 5), [world, month, view]);
  const [open, setOpen] = useState(false);
  if (!series.some((m) => m.made || m.spent)) return null;
  const max = Math.max(1, ...series.flatMap((m) => [m.made, m.spent]));
  return (
    <>
      <button className="repeat-toggle compare-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="hud">{t.finance.compare}</span>
        <Icon name="chevron" size={16} className="repeat-chev" />
      </button>
      {open && <div className="card compare-card">
        <div className="chart-head">
          <span />
          <span className="legend hud"><span className="dot" style={{ background: SAVED_COLOR }} />{t.finance.incomeLegend} <span className="dot" style={{ background: OVERSPENT_COLOR, marginLeft: 10 }} />{t.finance.spentLegend}</span>
        </div>
        <div className="compare-plot" role="img" aria-label={t.finance.compareAria}>
          {series.map((m) => (
            <div key={m.month} className={`compare-col ${m.month === month ? 'now' : ''}`}>
              <div className="compare-bars">
                <span style={{ height: `${(m.made / max) * 100}%`, background: SAVED_COLOR }} title={formatMoney(m.made)} />
                <span style={{ height: `${(m.spent / max) * 100}%`, background: OVERSPENT_COLOR }} title={formatMoney(m.spent)} />
              </div>
              <div className="hud compare-label">{fmtDate(`${m.month}-01`, { month: 'short' }).replace('.', '')}</div>
            </div>
          ))}
        </div>
        <details className="chart-table">
          <summary className="hud dim">{t.bank.showTable}</summary>
          <table>
            <thead><tr><th /><th>{t.finance.incomeLegend}</th><th>{t.finance.spentLegend}</th></tr></thead>
            <tbody>{series.map((m) => <tr key={m.month}><td>{monthLabel(m.month, 'short')}</td><td className="tnum">{formatMoney(m.made)}</td><td className="tnum">{formatMoney(m.spent)}</td></tr>)}</tbody>
          </table>
        </details>
        {changes.length > 0 && (
          <>
            <div className="hud dim" style={{ fontSize: 12, marginTop: 14 }}>{t.finance.byCategory}</div>
            <div className="col" style={{ gap: 6, marginTop: 8 }}>
              {changes.map((c) => (
                <div key={c.category} className="row cat-change">
                  <span className="grow">{categoryLabel('spent', c.category, world.categories)}</span>
                  <span className="hud tnum">{formatMoneyCompact(c.now)}</span>
                  <span className={`hud tnum cat-delta ${c.change > 0 ? 'up' : c.change < 0 ? 'down' : ''}`}>
                    {c.change === 0 ? t.finance.noChange : `${c.change > 0 ? '+' : '−'}${formatMoneyCompact(Math.abs(c.change))}`}
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </div>}
    </>
  );
}

/** The couple's own categories: add, rename, archive (never delete: old entries keep the name). */
export function CategoriesSheet({ onClose }: { onClose: () => void }) {
  const t = useT();
  const s = useStore();
  const world = s.world!;
  const [kind, setKind] = useState<MoneyKind>('spent');
  const [editing, setEditing] = useState<MoneyCategoryRow | 'new' | null>(null);
  const own = world.categories.filter((c) => c.kind === kind);
  const active = own.filter((c) => !c.archived), archived = own.filter((c) => c.archived);
  const [busy, guard] = useBusy();
  const archive = (c: MoneyCategoryRow, on: boolean) => guard(async () => {
    await s.run(() => backend.updateCategory(c.id, { archived: on }), on ? t.finance.categoryArchived : t.finance.categorySaved);
  });
  if (editing) return <CategoryEdit kind={kind} cat={editing === 'new' ? null : editing} onClose={() => setEditing(null)} />;
  return (
    <Sheet onClose={onClose} accent={SAVED_COLOR}>
      <div className="sheet-body categories-sheet">
        <div className="display" style={{ fontSize: 28 }}>{t.finance.manageCategories}</div>
        <p className="dim" style={{ marginTop: 4 }}>{t.finance.categoriesHint}</p>
        <div className="seg" style={{ marginTop: 10 }}>
          <button className={`seg-btn hud ${kind === 'spent' ? 'on' : ''}`} onClick={() => setKind('spent')}>{t.finance.forSpending}</button>
          <button className={`seg-btn hud ${kind === 'made' ? 'on' : ''}`} onClick={() => setKind('made')}>{t.finance.forIncome}</button>
        </div>
        <div className="col" style={{ gap: 6, marginTop: 12 }}>
          {active.map((c) => (
            <div key={c.id} className="entry-row">
              <Icon name={c.icon} size={18} />
              <button className="grow" style={{ textAlign: 'left', fontWeight: 600 }} onClick={() => setEditing(c)}>{c.label}</button>
              <button className="btn sm ghost" disabled={busy} onClick={() => archive(c, true)}><Icon name="archive" size={14} /> {t.finance.archive}</button>
            </div>
          ))}
          {archived.length > 0 && <div className="label" style={{ marginTop: 8 }}>{t.finance.archived}</div>}
          {archived.map((c) => (
            <div key={c.id} className="entry-row dim">
              <Icon name={c.icon} size={18} />
              <span className="grow">{c.label}</span>
              <button className="btn sm ghost" disabled={busy} onClick={() => archive(c, false)}>{t.finance.restore}</button>
            </div>
          ))}
        </div>
        <button className="btn block" style={{ marginTop: 14 }} onClick={() => setEditing('new')}><Icon name="plus" size={16} /> {t.finance.newCategory}</button>
      </div>
    </Sheet>
  );
}

export function CategoryEdit({ kind, cat, onClose, onCreated }: { kind: MoneyKind; cat: MoneyCategoryRow | null; onClose: () => void; onCreated?: (id: string) => void }) {
  const t = useT();
  const s = useStore();
  const [label, setLabel] = useState(cat?.label ?? '');
  const [icon, setIcon] = useState(cat?.icon ?? 'tag');
  const [busy, guard] = useBusy();
  const valid = label.trim().length > 0 && label.trim().length <= 30;
  const save = () => guard(async () => {
    if (!valid) return;
    let id: string | null = null;
    const ok = await s.run(async () => {
      if (cat) await backend.updateCategory(cat.id, { label: label.trim(), icon });
      else id = await backend.addCategory({ kind, label: label.trim(), icon });
      return true;
    }, t.finance.categorySaved);
    if (ok) { if (id) onCreated?.(id); onClose(); }
  });
  return (
    <Sheet onClose={onClose} accent={SAVED_COLOR}>
      <div className="sheet-body">
        <div className="display" style={{ fontSize: 28 }}>{cat ? cat.label : t.finance.newCategory}</div>
        <div className="field" style={{ marginTop: 10 }}><label>{t.finance.categoryName}</label>
          <input className="input" data-autofocus maxLength={30} value={label} onChange={(e) => setLabel(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
        </div>
        <div className="field"><label>{t.finance.categoryIcon}</label>
          <div className="icon-grid">{CATEGORY_ICONS.map((i) => <button key={i} aria-label={i} aria-pressed={icon === i} className={`icon-pick ${icon === i ? 'on' : ''}`} onClick={() => setIcon(i)}><Icon name={i} size={20} /></button>)}</div>
        </div>
        <button className="btn block primary" style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>{t.bank.saveChanges}</button>
      </div>
    </Sheet>
  );
}

