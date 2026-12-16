// Decision Center: deciding something together. Options (with what they cost), then each partner answers on their
// own: a score per option, what matters, what worries them, a compromise, the most to spend. The server keeps an
// answer private until both are in; then both see both, side by side, and make the call. No scores to win, no AI.
import { useEffect, useMemo, useRef, useState } from 'react';
import { useStore } from '../store';
import { backend } from '../backend';
import { Icon } from '../components/Icon';
import { Sheet } from '../components/Sheet';
import { confirmAsk } from '../components/Confirm';
import { useBusy } from '../lib/useBusy';
import { sfx } from '../lib/sound';
import { fill, plural, pushText, useT } from '../i18n';
import { fmtDate } from '../i18n/format';
import { compareOptions, decisionStage, sortDecisions, waitingOnMe, type DecisionStage, type OptionRow } from '../game/decisions';
import { amountInput, formatMoney } from '../game/money';
import { dayKey } from '../game/stats';
import { SCORES, type Decision, type DecisionAnswer, type DecisionOption, type World } from '../game/types';

type View =
  | { kind: 'list' }
  | { kind: 'decision'; id: string }
  | { kind: 'edit'; d: Decision | null }
  | { kind: 'answer'; id: string };

const longDay = (d: string) => fmtDate(d, { day: 'numeric', month: 'long' });
const costLabel = (c: number | null, free: string) => (c == null ? '' : c === 0 ? free : formatMoney(c));
const URL_DECIDE = '/?tab=phone&decide';

/** The card on the phone screen. */
export function DecideCard({ onOpen }: { onOpen: () => void }) {
  const t = useT();
  const { world, session, partner } = useStore();
  const uid = session?.userId ?? '';
  const open = (world?.decisions ?? []).filter((d) => !d.decided_at);
  const waiting = waitingOnMe(open, uid, partner?.id ?? null);
  return (
    <button className="card safehouse-card decide-card rise" onClick={onOpen} aria-label={t.decide.card}>
      <span className="decide-badge">
        <Icon name="scale" size={34} />
        {waiting > 0 && <span className="badge">{waiting}</span>}
      </span>
      <div className="safehouse-card-text">
        <div className="display" style={{ fontSize: 24 }}>{t.decide.card}</div>
        <div className="dim" style={{ fontSize: 14 }}>{waiting > 0 ? plural(t.decide.cardWaiting, waiting) : t.decide.cardLine}</div>
      </div>
      <Icon name="chevron" />
    </button>
  );
}

export function DecisionCenter({ onClose, startId }: { onClose: () => void; startId?: string | null }) {
  const { world, session } = useStore();
  const [view, setView] = useState<View>(() => (startId ? { kind: 'decision', id: startId } : { kind: 'list' }));
  const uid = session?.userId ?? '';
  const body_ = useRef<HTMLDivElement>(null);
  // each view starts at its top
  useEffect(() => { body_.current?.closest('.sheet')?.scrollTo({ top: 0 }); }, [view]);
  if (!world) return null;
  const partner = world.profiles.find((p) => p.id !== uid) ?? null;
  const decision = view.kind === 'decision' || view.kind === 'answer' ? world.decisions.find((d) => d.id === view.id) : undefined;
  const toList = () => setView({ kind: 'list' });
  const open = (id: string) => setView({ kind: 'decision', id });

  let body;
  if (view.kind === 'edit') body = <EditView d={view.d} world={world} uid={uid} onDone={(id) => (id ? open(id) : toList())} onBack={() => (view.d ? open(view.d.id) : toList())} />;
  else if (view.kind === 'answer' && decision) body = <AnswerView d={decision} world={world} uid={uid} partnerName={partner?.name ?? ''} onBack={() => open(decision.id)} />;
  else if (view.kind === 'decision' && decision) body = <DecisionView d={decision} world={world} uid={uid} onBack={toList} onEdit={() => setView({ kind: 'edit', d: decision })} onAnswer={() => setView({ kind: 'answer', id: decision.id })} />;
  else body = <ListView world={world} uid={uid} onOpen={open} onNew={() => setView({ kind: 'edit', d: null })} />;
  return <Sheet onClose={onClose} tall><div ref={body_} className="sheet-body decide" key={view.kind + ('id' in view ? view.id : '')}>{body}</div></Sheet>;
}

function stageText(stage: DecisionStage, t: ReturnType<typeof useT>, partnerName: string) {
  return fill(t.decide.stages[stage], { name: partnerName });
}

function ListView({ world, uid, onOpen, onNew }: { world: World; uid: string; onOpen: (id: string) => void; onNew: () => void }) {
  const t = useT();
  const partner = world.profiles.find((p) => p.id !== uid) ?? null;
  const list = useMemo(() => sortDecisions(world.decisions), [world.decisions]);
  const open = list.filter((d) => !d.decided_at), done = list.filter((d) => d.decided_at);
  const card = (d: Decision) => {
    const stage = decisionStage(d, uid, partner?.id ?? null);
    const n = world.decisionOptions.filter((o) => o.decision_id === d.id).length;
    const final = d.final_option_id ? world.decisionOptions.find((o) => o.id === d.final_option_id) : undefined;
    return (
      <button key={d.id} className={`card decision-card st-${stage}`} onClick={() => onOpen(d.id)}>
        <div className="decision-title">{d.title}</div>
        <div className="row decision-meta">
          <span className={`stage-pill hud st-${stage}`}>{stageText(stage, t, partner?.name ?? t.common.partner)}</span>
          <span className="hud dim">{final ? final.title : plural(t.decide.optionsN, n)}</span>
          {d.due_day && !d.decided_at && <span className={`hud ${d.due_day < dayKey(Date.now()) ? 'warn' : 'dim'}`}>{fill(t.decide.byDate, { date: longDay(d.due_day) })}</span>}
        </div>
      </button>
    );
  };
  return (
    <>
      <div className="row decide-head-row">
        <div className="display" style={{ fontSize: 30 }}>{t.decide.title}</div>
        <button className="btn sm primary" onClick={onNew}><Icon name="plus" size={15} /> {t.decide.new}</button>
      </div>
      <div className="dim" style={{ fontSize: 14, marginTop: 6 }}>{t.decide.cardLine}</div>
      {open.length === 0 && <div className="card empty-card dim" style={{ marginTop: 14 }}>{t.decide.empty}</div>}
      {open.length > 0 && <div className="section-title">{t.decide.open}</div>}
      <div className="col" style={{ gap: 8 }}>{open.map(card)}</div>
      {done.length > 0 && (
        <details className="done-goals">
          <summary className="hud dim">{t.decide.decided} · {done.length}</summary>
          <div className="col" style={{ gap: 8, marginTop: 8 }}>{done.map(card)}</div>
        </details>
      )}
    </>
  );
}

function DecisionView({ d, world, uid, onBack, onEdit, onAnswer }: {
  d: Decision; world: World; uid: string; onBack: () => void; onEdit: () => void; onAnswer: () => void;
}) {
  const t = useT();
  const s = useStore();
  const [busy, guard] = useBusy();
  const partner = world.profiles.find((p) => p.id !== uid) ?? null;
  const me = world.profiles.find((p) => p.id === uid);
  const pName = partner?.name ?? t.common.partner;
  const stage = decisionStage(d, uid, partner?.id ?? null);
  const options = world.decisionOptions.filter((o) => o.decision_id === d.id);
  const mine = world.decisionAnswers.find((a) => a.decision_id === d.id && a.user_id === uid);
  const theirs = stage === 'revealed' || stage === 'decided' ? world.decisionAnswers.find((a) => a.decision_id === d.id && a.user_id === partner?.id) : undefined;
  const rows = compareOptions(options, mine, theirs);
  const shown = !!theirs;
  const [title, setTitle] = useState('');
  const [cost, setCost] = useState('');
  const [pick, setPick] = useState<string | null>(d.final_option_id ?? rows[0]?.option.id ?? null);
  const [finalNote, setFinalNote] = useState(d.final_note);
  const final = d.final_option_id ? options.find((o) => o.id === d.final_option_id) : undefined;

  const addOption = () => guard(async () => {
    const name = title.trim();
    if (!name) return;
    const ok = await s.run(async () => { await backend.addDecisionOption({ decision_id: d.id, title: name, note: '', cost: cost ? Math.round(Number(cost) * 100) / 100 : null }); return true; });
    if (ok) { setTitle(''); setCost(''); sfx.tap(); }
  });
  const removeOption = (o: DecisionOption) => guard(async () => {
    if (!(await confirmAsk({ title: fill(t.decide.deleteOptionTitle, { title: o.title }), ok: t.decide.deleteOption }))) return;
    await s.run(async () => { await backend.deleteDecisionOption(o.id); return true; });
  });
  const decide = () => guard(async () => {
    if (!pick) return;
    const option = options.find((o) => o.id === pick);
    const ok = await s.run(async () => {
      await backend.updateDecision(d.id, { final_option_id: pick, final_note: finalNote.trim(), decided_at: new Date().toISOString() });
      return true;
    }, t.decide.decidedToast);
    if (!ok) return;
    sfx.cash();
    if (partner) s.notify(partner.id, (dd) => pushText(dd.push.decisionMade, { title: d.title, option: option?.title ?? '' }), URL_DECIDE, 'decide-' + d.id);
  });
  const reopen = () => guard(async () => { await s.run(async () => { await backend.updateDecision(d.id, { decided_at: null }); return true; }); });

  return (
    <>
      <button className="hud link-btn decide-back" onClick={onBack}><Icon name="chevron" size={14} className="flip" /> {t.decide.back}</button>
      <div className="row" style={{ alignItems: 'flex-start', gap: 10, marginTop: 6 }}>
        <div className="display grow decision-head">{d.title}</div>
        <button className="icon-btn" aria-label={t.decide.edit} onClick={onEdit}><Icon name="edit" size={18} /></button>
      </div>
      <div className="row decision-meta" style={{ marginTop: 6 }}>
        <span className={`stage-pill hud st-${stage}`}>{stageText(stage, t, pName)}</span>
        {d.due_day && !d.decided_at && <span className="hud dim">{fill(t.decide.byDate, { date: longDay(d.due_day) })}</span>}
      </div>
      {d.note && <div className="dim decision-note">{d.note}</div>}

      {final && (
        <div className="card decision-final">
          <div className="hud dim">{fill(t.decide.decidedOn, { date: longDay(d.decided_at!.slice(0, 10)) })}</div>
          <div className="display decision-final-title"><Icon name="check" size={22} /> {final.title}</div>
          {d.final_note && <div className="decision-final-note">{d.final_note}</div>}
          <button className="btn sm ghost" style={{ marginTop: 10 }} disabled={busy} onClick={reopen}>{t.decide.reopen}</button>
        </div>
      )}

      <div className="section-title">{shown ? t.decide.compare : t.decide.options}</div>
      {options.length < 2 && !d.decided_at && <div className="dim" style={{ fontSize: 14, marginBottom: 8 }}>{t.decide.noOptions}</div>}
      <div className="col" style={{ gap: 8 }}>
        {rows.map((r) => <OptionCard key={r.option.id} r={r} shown={shown} answered={!!mine} partnerName={pName} canRemove={!d.decided_at && !shown} onRemove={() => removeOption(r.option)} />)}
      </div>
      {!d.decided_at && !shown && (
        <form className="add-option" onSubmit={(e) => { e.preventDefault(); addOption(); }}>
          <input className="input" maxLength={80} placeholder={t.decide.optionPh} aria-label={t.decide.addOption} value={title} onChange={(e) => setTitle(e.target.value)} />
          <div className="row" style={{ gap: 6 }}>
            <input className="input grow" inputMode="decimal" placeholder={t.decide.cost} aria-label={t.decide.cost} value={cost} onChange={(e) => setCost(amountInput(e.target.value))} />
            <button className="btn primary" type="submit" aria-label={t.decide.addOption} disabled={busy || !title.trim()}><Icon name="plus" size={16} /> {t.planner.addItem}</button>
          </div>
        </form>
      )}

      {!d.decided_at && stage !== 'revealed' && (
        <div className="card decide-private">
          <Icon name="lock" size={20} />
          <div className="grow">
            <div className="hud">{t.decide.yourAnswer}</div>
            <div className="dim" style={{ fontSize: 14 }}>
              {stage === 'waiting' ? fill(t.decide.sentWaiting, { name: pName })
                : stage === 'yourTurn' ? fill(t.decide.partnerIn, { name: pName })
                : mine ? t.decide.draftSaved : fill(t.decide.answerHint, { name: pName })}
            </div>
            <button className={`btn sm ${stage === 'waiting' ? 'ghost' : 'primary'}`} style={{ marginTop: 10 }} disabled={options.length === 0} onClick={onAnswer}>
              {mine ? t.decide.editAnswer : t.decide.startAnswer}
            </button>
          </div>
        </div>
      )}

      {shown && (
        <>
          <div className="section-title">{t.decide.answers}</div>
          <div className="answers-grid">
            <AnswerCard who={me?.name ?? t.decide.you} a={mine} />
            <AnswerCard who={pName} a={theirs} />
          </div>
        </>
      )}

      {stage === 'revealed' && options.length > 0 && (
        <>
          <div className="section-title">{t.decide.finalTitle}</div>
          <div className="field"><label>{t.decide.pickFinal}</label>
            <div className="col" style={{ gap: 6 }} role="radiogroup" aria-label={t.decide.pickFinal}>
              {rows.map((r) => (
                <button key={r.option.id} role="radio" aria-checked={pick === r.option.id} className={`level-card card ${pick === r.option.id ? 'on' : ''}`} onClick={() => setPick(r.option.id)}>
                  <div className="grow" style={{ textAlign: 'left', minWidth: 0 }}><div className="hud" style={{ fontSize: 14, overflowWrap: 'anywhere' }}>{r.option.title}</div></div>
                  <span className={`radio ${pick === r.option.id ? 'on' : ''}`} />
                </button>
              ))}
            </div>
          </div>
          <div className="field"><label>{t.decide.finalNote}</label>
            <input className="input" maxLength={500} placeholder={t.decide.finalNotePh} value={finalNote} onChange={(e) => setFinalNote(e.target.value)} />
          </div>
          <button className="btn primary block" style={{ marginTop: 12 }} disabled={busy || !pick} onClick={decide}><Icon name="check" size={16} /> {t.decide.decide}</button>
        </>
      )}
    </>
  );
}

function OptionCard({ r, shown, answered, partnerName, canRemove, onRemove }: {
  r: OptionRow; shown: boolean; answered: boolean; partnerName: string; canRemove: boolean; onRemove: () => void;
}) {
  const t = useT();
  const o = r.option;
  const who = (w: 'me' | 'partner') => (w === 'me' ? t.decide.you : partnerName);
  const chip = (label: string, v: number | null) => (
    <span className={`score-chip s${v ?? 0}`}>{label} · {v == null ? t.decide.unrated : `${v} ${t.decide.scoreNames[v - 1]}`}</span>
  );
  return (
    <div className={`card option-card ${r.together ? 'together' : ''} ${r.apart ? 'apart' : ''}`}>
      <div className="row" style={{ alignItems: 'flex-start', gap: 8 }}>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="option-title">{o.title}</div>
          {o.note && <div className="dim" style={{ fontSize: 13 }}>{o.note}</div>}
        </div>
        {o.cost != null && <span className="hud option-cost-tag">{costLabel(o.cost, t.decide.free)}</span>}
        {canRemove && <button className="icon-btn sm" aria-label={`${t.decide.deleteOption}: ${o.title}`} onClick={onRemove}><Icon name="x" size={14} /></button>}
      </div>
      {(shown || answered) && (
        <div className="score-chips">
          {chip(t.decide.you, r.mine)}
          {shown && chip(partnerName, r.theirs)}
        </div>
      )}
      {shown && (r.together || r.apart || r.notFor.length > 0 || r.over.length > 0) && (
        <div className="option-flags hud">
          {r.together && <span className="ok">{t.decide.together}</span>}
          {r.apart && <span className="warn">{t.decide.apart}</span>}
          {r.notFor.map((w) => <span key={'n' + w} className="warn">{fill(t.decide.notFor, { name: who(w) })}</span>)}
          {r.over.map((w) => <span key={'o' + w} className="dim">{fill(t.decide.over, { name: who(w) })}</span>)}
        </div>
      )}
    </div>
  );
}

function AnswerCard({ who, a }: { who: string; a: DecisionAnswer | undefined }) {
  const t = useT();
  const line = (label: string, v: string) => (v ? <div className="answer-line"><div className="hud dim">{label}</div><div>{v}</div></div> : null);
  return (
    <div className="card answer-card">
      <div className="hud answer-who">{who}</div>
      {line(t.decide.priorities, a?.priorities ?? '')}
      {line(t.decide.concerns, a?.concerns ?? '')}
      {line(t.decide.compromise, a?.compromise ?? '')}
      {a?.max_cost != null && line(t.decide.maxCost, formatMoney(a.max_cost))}
      {!a?.priorities && !a?.concerns && !a?.compromise && a?.max_cost == null && <div className="dim">—</div>}
    </div>
  );
}

function AnswerView({ d, world, uid, partnerName, onBack }: { d: Decision; world: World; uid: string; partnerName: string; onBack: () => void }) {
  const t = useT();
  const s = useStore();
  const [busy, guard] = useBusy();
  const options = world.decisionOptions.filter((o) => o.decision_id === d.id).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const mine = world.decisionAnswers.find((a) => a.decision_id === d.id && a.user_id === uid);
  const [scores, setScores] = useState<Record<string, number>>(mine?.scores ?? {});
  const [priorities, setPriorities] = useState(mine?.priorities ?? '');
  const [concerns, setConcerns] = useState(mine?.concerns ?? '');
  const [compromise, setCompromise] = useState(mine?.compromise ?? '');
  const [maxCost, setMaxCost] = useState(mine?.max_cost != null ? String(mine.max_cost) : '');
  const partner = world.profiles.find((p) => p.id !== uid) ?? null;
  const me = world.profiles.find((p) => p.id === uid);
  const ids = new Set(options.map((o) => o.id));

  const save = (sent: boolean) => guard(async () => {
    const fields = {
      scores: Object.fromEntries(Object.entries(scores).filter(([k]) => ids.has(k))),
      priorities: priorities.trim(), concerns: concerns.trim(), compromise: compromise.trim(),
      max_cost: maxCost ? Math.round(Number(maxCost) * 100) / 100 : null,
    };
    const wasSent = !!mine?.submitted_at;
    const ok = await s.run(async () => { await backend.saveDecisionAnswer(d.id, fields, sent); return true; }, sent ? t.decide.sent : t.decide.draftSaved);
    if (!ok) return;
    if (sent && !wasSent && partner) {
      sfx.tap();
      const both = d.answered.includes(partner.id);
      s.notify(partner.id, (dd) => (both
        ? pushText(dd.push.decisionRevealed, { title: d.title })
        : pushText(dd.push.decisionAnswered, { name: me?.name ?? dd.common.partner, title: d.title })), URL_DECIDE, 'decide-' + d.id);
    }
    onBack();
  });

  return (
    <>
      <button className="hud link-btn decide-back" onClick={onBack}><Icon name="chevron" size={14} className="flip" /> {d.title}</button>
      <div className="display" style={{ fontSize: 28, marginTop: 6 }}>{t.decide.answerTitle}</div>
      <div className="row dim" style={{ fontSize: 14, gap: 6, alignItems: 'center' }}><Icon name="lock" size={14} /> {fill(t.decide.answerHint, { name: partnerName })}</div>
      <div className="section-title">{t.decide.rate}</div>
      <div className="col" style={{ gap: 10 }}>
        {options.map((o) => (
          <div key={o.id} className="card rate-card">
            <div className="row" style={{ gap: 8 }}>
              <div className="grow option-title">{o.title}</div>
              {o.cost != null && <span className="hud option-cost-tag">{costLabel(o.cost, t.decide.free)}</span>}
            </div>
            <div className="seg score-seg" role="radiogroup" aria-label={o.title}>
              {SCORES.map((v) => (
                <button key={v} role="radio" aria-checked={scores[o.id] === v} aria-label={`${v} · ${t.decide.scoreNames[v - 1]}`}
                  className={`seg-btn hud s${v} ${scores[o.id] === v ? 'on' : ''}`} onClick={() => setScores({ ...scores, [o.id]: v })}>{v}</button>
              ))}
            </div>
            <div className="hud dim score-name">{scores[o.id] ? t.decide.scoreNames[scores[o.id] - 1] : t.decide.unrated}</div>
          </div>
        ))}
      </div>
      <div className="field" style={{ marginTop: 14 }}><label>{t.decide.priorities}</label>
        <input className="input" maxLength={500} placeholder={t.decide.prioritiesPh} value={priorities} onChange={(e) => setPriorities(e.target.value)} />
      </div>
      <div className="field"><label>{t.decide.concerns}</label>
        <input className="input" maxLength={500} placeholder={t.decide.concernsPh} value={concerns} onChange={(e) => setConcerns(e.target.value)} />
      </div>
      <div className="field"><label>{t.decide.compromise}</label>
        <input className="input" maxLength={500} placeholder={t.decide.compromisePh} value={compromise} onChange={(e) => setCompromise(e.target.value)} />
      </div>
      <div className="field"><label>{t.decide.maxCost}</label>
        <input className="input" inputMode="decimal" placeholder={t.decide.costPh} value={maxCost} onChange={(e) => setMaxCost(amountInput(e.target.value))} />
      </div>
      <div className="mute hud" style={{ fontSize: 11, marginTop: 8 }}>{fill(t.decide.sendHint, { name: partnerName })}</div>
      <div className="sheet-actions">
        <button className="btn ghost" disabled={busy} onClick={() => save(false)}>{t.decide.saveDraft}</button>
        <button className="btn grow primary" disabled={busy} onClick={() => save(true)}><Icon name="send" size={16} /> {t.decide.send}</button>
      </div>
    </>
  );
}

function EditView({ d, world, uid, onDone, onBack }: { d: Decision | null; world: World; uid: string; onDone: (id: string | null) => void; onBack: () => void }) {
  const t = useT();
  const s = useStore();
  const [busy, guard] = useBusy();
  const [title, setTitle] = useState(d?.title ?? '');
  const [note, setNote] = useState(d?.note ?? '');
  const [day, setDay] = useState(d?.due_day ?? '');
  const valid = title.trim().length > 0 && title.trim().length <= 80 && note.length <= 1000;
  const today = dayKey(Date.now());

  const save = () => guard(async () => {
    if (!valid) return;
    const f = { title: title.trim(), note: note.trim(), due_day: day || null };
    const id = await s.run(async () => {
      if (d) { await backend.updateDecision(d.id, f); return d.id; }
      return backend.addDecision(f);
    }, d ? t.decide.saved : t.decide.added);
    if (!id) return;
    if (!d) {
      const partner = world.profiles.find((p) => p.id !== uid);
      const me = world.profiles.find((p) => p.id === uid);
      if (partner) s.notify(partner.id, (dd) => pushText(dd.push.decisionAdded, { name: me?.name ?? dd.common.partner, title: f.title }), URL_DECIDE, 'decide-' + id);
    }
    onDone(id);
  });
  const remove = () => guard(async () => {
    if (!d || !(await confirmAsk({ title: fill(t.decide.deleteTitle, { title: d.title }), body: t.decide.deleteBody, ok: t.common.delete }))) return;
    const ok = await s.run(async () => { await backend.deleteDecision(d.id); return true; }, t.decide.deleted);
    if (ok) onDone(null);
  });

  return (
    <div className="decide-edit">
      <button className="hud link-btn decide-back" onClick={onBack}><Icon name="chevron" size={14} className="flip" /> {d ? d.title : t.decide.back}</button>
      <div className="display" style={{ fontSize: 28, marginTop: 6 }}>{d ? t.decide.edit : t.decide.new}</div>
      <div className="field" style={{ marginTop: 10 }}><label>{t.decide.what}</label>
        <input className="input" data-autofocus maxLength={80} placeholder={t.decide.whatPh} value={title} onChange={(e) => setTitle(e.target.value)} />
      </div>
      <div className="field"><label>{t.decide.note}</label>
        <textarea className="input" maxLength={1000} rows={3} placeholder={t.decide.notePh} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <div className="field"><label>{t.decide.when}</label>
        <input className="input" type="date" aria-label={t.decide.when} min={d?.due_day && d.due_day < today ? d.due_day : today} value={day} onChange={(e) => setDay(e.target.value)} />
      </div>
      {day && <button className="hud link-btn" onClick={() => setDay('')}>{t.decide.noDate}</button>}
      {d ? (
        <div className="sheet-actions">
          <button className="btn bad" disabled={busy} onClick={remove}><Icon name="trash" size={16} /> {t.common.delete}</button>
          <button className="btn grow primary" disabled={!valid || busy} onClick={save}>{t.bank.saveChanges}</button>
        </div>
      ) : (
        <button className="btn block primary" style={{ marginTop: 16 }} disabled={!valid || busy} onClick={save}>{t.decide.create}</button>
      )}
    </div>
  );
}
