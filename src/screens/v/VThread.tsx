// One conversation with V: personal (me and V) or shared (both of us and V). Reuses the couple chat's bubbles.
// V answers in a personal talk after each message; in the shared one only when called (@V or the V button).
// While it writes: "V is thinking…" and Stop; after: "Another version"; on failure: the reason and "Try again".
import { Fragment, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { fill, useLang, useT } from '../../i18n';
import { fmtDate } from '../../i18n/format';
import { DEFAULT_LOOK, vAvatarUrl, vFaceUrl, type VLook } from '../../art/vAvatar';
import type { VBackend, VMsg, VReminder, VThread } from '../../v/types';
import { calledV } from '../../v/call';
import { linkParts } from '../../v/text';

const MAX = 2000;

/** V writes plain text; **bold** is the only mark it may use, and web links (search sources) open in a new tab. */
function richText(s: string): ReactNode {
  return linkParts(s).map((p, j) => (p.href
    ? <a key={j} href={p.href} target="_blank" rel="noopener noreferrer nofollow" className="v-link">{p.text}</a>
    : <Fragment key={j}>{p.text.split(/(\*\*[^*\n]+\*\*)/g).map((part, i) => (part.startsWith('**') && part.endsWith('**') && part.length > 4 ? <b key={i}>{part.slice(2, -2)}</b> : <Fragment key={i}>{part}</Fragment>))}</Fragment>));
}

export function VThreadView({ vb, thread, me, names, look, sharedOn, onBack, onMenu, toast }: {
  vb: VBackend; thread: VThread; me: string; names: Record<string, string>; look: VLook; sharedOn: boolean;
  onBack: () => void; onMenu: () => void; toast: (s: string) => void;
}) {
  const all = useT();
  const t = all.v;
  const lang = useLang();
  const shared = thread.kind === 'shared';
  const partnerName = Object.entries(names).find(([id]) => id !== me)?.[1] ?? all.common.partner;
  const [msgs, setMsgs] = useState<VMsg[] | null>(null);
  const [reminders, setReminders] = useState<VReminder[]>([]);
  const [draft, setDraft] = useState('');
  const [callV, setCallV] = useState(false);
  const [stream, setStream] = useState<{ text: string; ac: AbortController } | null>(null);
  const [error, setError] = useState<{ code: string; retry?: () => void } | null>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  const reload = useCallback(async () => {
    const [m, r] = await Promise.all([vb.messages(thread.id), vb.reminders()]);
    setMsgs(m);
    setReminders(r);
  }, [vb, thread.id]);
  useEffect(() => { void reload(); return vb.subscribe(() => { void reload(); }); }, [vb, reload]);
  useLayoutEffect(() => { const l = listRef.current; if (l) l.scrollTop = l.scrollHeight; }, [msgs, stream?.text, error]);

  const ask = useCallback(async (regenerate: boolean) => {
    const ac = new AbortController();
    setError(null);
    setStream({ text: '', ac });
    const r = await vb.ask(thread.id, { regenerate, lang }, (d) => setStream((s) => (s ? { ...s, text: s.text + d } : s)), ac.signal);
    setStream(null);
    await reload();
    if (!r.ok) setError({ code: r.code, retry: () => void ask(false) });
    else if (r.nearCap) toast(t.nearCap);
  }, [vb, thread.id, lang, reload, toast, t.nearCap]);

  const submit = async (text: string) => {
    const body = text.trim();
    if (!body || body.length > MAX || stream) return;
    const toV = shared ? callV || calledV(body) : true;
    if (shared && toV && !sharedOn) { setError({ code: 'shared_off' }); return; }
    setDraft('');
    setCallV(false);
    let m: VMsg;
    try { m = await vb.send(thread.id, body, shared ? toV : false); } catch {
      setDraft(body);
      setError({ code: 'network', retry: () => void submit(body) });
      return;
    }
    setMsgs((p) => [...(p ?? []), m]);
    if (toV) await ask(false);
  };

  const last = msgs?.at(-1);
  const canRegenerate = !stream && last?.role === 'v' && (!shared || sharedOn);
  const vName = look.name || DEFAULT_LOOK.name;
  const avatar = vFaceUrl(look);
  const errText = error ? (t.err[error.code as keyof typeof t.err] ?? t.err.other) : '';

  const reminderState = (m: VMsg) => reminders.find((r) => r.message_id === m.id);
  const card = (m: VMsg) => {
    const c = m.card;
    if (!c || c.type !== 'reminder') return null;
    const mine = c.for === me;
    const r = reminderState(m);
    return (
      <div className="v-card" data-state={r ? (r.cancelled_at ? 'cancelled' : 'set') : 'proposed'}>
        <div className="v-card-head hud"><Icon name="bell" size={14} /> {t.reminder} · {fmtDate(c.due_at.slice(0, 10), { weekday: 'short', month: 'short', day: 'numeric' })}, {c.local.slice(11)}</div>
        <div className="v-card-text">{c.text}</div>
        {!mine ? <div className="v-card-note dim">{fill(t.notForYou, { name: names[c.for] ?? all.common.partner })}</div>
          : r ? (
            <div className="v-card-row">
              <span className={`v-card-done ${r.cancelled_at ? 'off' : ''}`}><Icon name={r.cancelled_at ? 'x' : 'check'} size={15} /> {r.cancelled_at ? t.cancelled : t.confirmed}</span>
              {!r.cancelled_at && !r.sent_at && <button type="button" className="btn ghost sm" onClick={() => void vb.cancelReminder(r.id).then(reload)}>{t.cancelReminder}</button>}
            </div>
          ) : <button type="button" className="btn primary sm" onClick={() => void vb.confirmReminder(m).then(reload).catch(() => setError({ code: 'other' }))}>{t.confirm}</button>}
      </div>
    );
  };

  return (
    <div className="v-thread">
      <header className="chat-head v-head">
        <button className="icon-btn chat-back" aria-label={all.chat.back} onClick={onBack}><Icon name="back" /></button>
        <img className="v-ava" src={avatar} alt="" width={38} height={38} />
        <div className="chat-who">
          <div className="chat-name">{vName}</div>
          <div className="chat-status hud">{stream ? fill(t.thinking, { name: vName }) : shared ? fill(t.sharedLine, { name: partnerName }) : t.personalLine}</div>
        </div>
        <button className="icon-btn" aria-label={t.menu} onClick={onMenu}><Icon name="more" /></button>
      </header>

      <div className="chat-list v-list" ref={listRef} aria-live="polite">
        {vb.demo && <div className="chat-sys v-demo-note">{t.demoBanner}</div>}
        {shared && <div className="chat-sys v-shared-note">{t.sharedBanner}</div>}
        {msgs && msgs.length === 0 && !stream && (
          <div className="v-empty">
            <img src={vAvatarUrl(look, 6)} alt="" className="v-empty-bust" />
            <p className="v-empty-title">{t.emptyTitle}</p>
            <p className="dim">{shared ? fill(t.emptySharedLine, { name: vName }) : fill(t.emptyLine, { name: vName })}</p>
            <div className="v-starters">
              {(shared ? t.startersShared : t.starters).map((s) => (
                <button key={s} type="button" className="v-starter" onClick={() => { setDraft(s); inputRef.current?.focus(); }}>{s}</button>
              ))}
            </div>
          </div>
        )}
        {msgs?.map((m, i) => {
          const prev = msgs[i - 1];
          const first = !prev || prev.role !== m.role || prev.author !== m.author;
          if (m.role === 'v') {
            return (
              <div key={m.id} className={`bubble-row theirs v-row ${first ? 'first' : ''}`} data-role="v">
                <div className="v-line">
                  <img className="v-ava sm" src={avatar} alt="" width={26} height={26} />
                  <div className="bubble v-bubble" data-first={first} data-last="true">
                    {m.body && <span className="bubble-text">{richText(m.body)}</span>}
                    {card(m)}
                    <span className="bubble-meta">
                      {m.imitation && <span className="v-imitation">{t.imitation}</span>}
                      {m.status === 'stopped' && <span>{t.stopped}</span>}
                    </span>
                  </div>
                </div>
              </div>
            );
          }
          const mine = m.author === me;
          return (
            <div key={m.id} className={`bubble-row ${mine ? 'mine' : 'theirs'} ${first ? 'first' : ''}`} data-role="user">
              {shared && !mine && first && <div className="v-speaker hud">{names[m.author ?? ''] ?? all.common.partner}</div>}
              <div className="bubble" data-first={first} data-last="true">
                <span className="bubble-text">{m.body}</span>
                {shared && m.to_v && <span className="bubble-meta"><Icon name="at" size={12} /> {vName}</span>}
              </div>
            </div>
          );
        })}
        {stream && (
          <div className="bubble-row theirs v-row first" data-role="v" data-streaming="true">
            <div className="v-line">
              <img className="v-ava sm" src={avatar} alt="" width={26} height={26} />
              <div className="bubble v-bubble">
                {stream.text ? <span className="bubble-text">{richText(stream.text)}</span> : <span className="v-dots" aria-label={fill(t.thinking, { name: vName })}><i /><i /><i /></span>}
              </div>
            </div>
          </div>
        )}
        {error && (
          <div className="v-error" role="alert">
            <Icon name="alert" size={16} /> <span>{errText}</span>
            {error.retry && <button type="button" className="btn ghost sm" onClick={error.retry}>{t.retry}</button>}
          </div>
        )}
        {canRegenerate && !error && (
          <button type="button" className="v-again" onClick={() => void ask(true)}><Icon name="refresh" size={14} /> {t.again}</button>
        )}
      </div>

      <form className="chat-composer v-composer" onSubmit={(e) => { e.preventDefault(); void submit(draft); }}>
        {draft.length > MAX - 200 && <div className={`v-count hud ${draft.length > MAX ? 'over' : ''}`}>{fill(t.tooLong, { n: MAX - draft.length })}</div>}
        <div className="chat-compose-row">
          {shared && (
            <button type="button" className={`icon-btn v-callv ${callV || calledV(draft) ? 'on' : ''}`} aria-pressed={callV || calledV(draft)}
              aria-label={callV ? t.callVOn : t.callV} disabled={!sharedOn} onClick={() => setCallV((v) => !v)}><Icon name="at" /></button>
          )}
          <textarea
            ref={inputRef} className="input chat-input" rows={1} value={draft} maxLength={MAX + 200}
            placeholder={shared ? t.writeShared : fill(t.write, { name: vName })} aria-label={shared ? t.writeShared : fill(t.write, { name: vName })}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !('ontouchstart' in window)) { e.preventDefault(); void submit(draft); } }}
          />
          {stream ? (
            <button type="button" className="icon-btn v-stop" aria-label={t.stop} onClick={() => stream.ac.abort()}><Icon name="stop" /></button>
          ) : (
            <button type="submit" className="icon-btn chat-send" aria-label={t.send} disabled={!draft.trim() || draft.length > MAX}><Icon name="send" /></button>
          )}
        </div>
      </form>
    </div>
  );
}
