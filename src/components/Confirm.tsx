import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { tr } from '../i18n';

/** A question the app asks before something that can't be undone, in the app's own style
 *  (instead of the browser's confirm(), which shows the site's address and looks like a warning). */
export interface Ask {
  title: string;
  body?: string;
  /** The action, named for what happens: "Delete", "Turn down". */
  ok: string;
  cancel?: string;
  tone?: 'bad' | 'primary';
  /** Ask for a line of text as well, e.g. a reason. The answer is the text (possibly empty). */
  input?: { label: string; placeholder?: string; suggestions?: string[]; max?: number; className?: string };
}

type Pending = Ask & { resolve: (answer: string | null) => void };
let show: ((p: Pending) => void) | null = null;

/** Resolves true when the player confirms, false when they back out. */
export function confirmAsk(a: Omit<Ask, 'input'>): Promise<boolean> {
  return askText(a).then((x) => x !== null);
}

/** Resolves with the typed text when confirmed (empty when nothing typed), null when they back out. */
export function askText(a: Ask): Promise<string | null> {
  if (!show) return Promise.resolve(window.confirm(a.title) ? '' : null); // no host mounted (never in the app)
  return new Promise((resolve) => show!({ ...a, resolve }));
}

export function ConfirmHost() {
  const [p, setP] = useState<Pending | null>(null);
  const [text, setText] = useState('');
  const okRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    show = (next) => { setText(''); setP(next); };
    return () => { show = null; };
  }, []);
  const close = (answer: string | null) => {
    if (!p) return;
    p.resolve(answer);
    setP(null);
  };
  useEffect(() => {
    if (!p) return;
    (p.input ? inputRef.current : okRef.current)?.focus({ preventScroll: true });
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(null); } };
    window.addEventListener('keydown', k, true);
    return () => window.removeEventListener('keydown', k, true);
  }, [p]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!p) return null;
  const node = (
    <div className="confirm-wrap" onClick={() => close(null)}>
      <div className="confirm" role="alertdialog" aria-modal="true" aria-labelledby="confirm-title" onClick={(e) => e.stopPropagation()}>
        <div id="confirm-title" className="confirm-title">{p.title}</div>
        {p.body && <p className="confirm-body">{p.body}</p>}
        {p.input && (
          <form className="field confirm-field" onSubmit={(e) => { e.preventDefault(); close(text.trim()); }}>
            <label htmlFor="confirm-input">{p.input.label}</label>
            <input id="confirm-input" ref={inputRef} className={`input ${p.input.className ?? ''}`} value={text} maxLength={p.input.max ?? 140}
              placeholder={p.input.placeholder} onChange={(e) => setText(e.target.value)} />
            {!!p.input.suggestions?.length && (
              <div className="confirm-chips">
                {p.input.suggestions.map((s) => (
                  <button key={s} type="button" className={`chip ${text === s ? 'on' : ''}`} onClick={() => setText(s)}>{s}</button>
                ))}
              </div>
            )}
          </form>
        )}
        <div className="confirm-actions">
          <button className="btn ghost" onClick={() => close(null)}>{p.cancel ?? tr().common.cancel}</button>
          <button ref={okRef} className={`btn ${p.tone === 'primary' ? 'primary' : 'bad solid'}`} onClick={() => close(text.trim())}>{p.ok}</button>
        </div>
      </div>
    </div>
  );
  const root = document.querySelector('.app') ?? document.body;
  return createPortal(node, root);
}
