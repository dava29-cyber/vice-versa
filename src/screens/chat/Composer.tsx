// Writing a message: the field grows to five lines, Enter sends (Shift+Enter is a new line), the draft stays
// on the phone if the chat is closed, and the partner sees "typing…" (at most one signal every 2 s).
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n';
import { CHAT_MAX } from '../../game/types';

const DRAFT = 'vv-chat-draft';
const drafts = (): Record<string, string> => {
  try { return JSON.parse(localStorage.getItem(DRAFT) ?? '{}') as Record<string, string>; } catch { return {}; }
};
const saveDraft = (me: string, text: string) => {
  const all = drafts();
  if (text) all[me] = text; else delete all[me];
  try { localStorage.setItem(DRAFT, JSON.stringify(all)); } catch { /* storage full */ }
};

export function Composer({ me, onSend, onTyping, onAttach, above, edit }: {
  me: string;
  /** changing one of my messages: its text is in the field until it is saved or dropped (the draft waits) */
  edit?: { id: string; body: string } | null;
  onSend: (text: string) => void;
  onTyping: () => void;
  onAttach?: () => void;
  /** what sits right above the field (the message being answered or changed) */
  above?: ReactNode;
}) {
  const t = useT();
  const [text, setText] = useState(() => drafts()[me] ?? '');
  const ref = useRef<HTMLTextAreaElement>(null);
  const lastTyping = useRef(0);

  const stash = useRef<string | null>(null);
  useEffect(() => {
    if (edit) {
      if (stash.current === null) stash.current = text;
      setText(edit.body);
      ref.current?.focus();
    } else if (stash.current !== null) {
      setText(stash.current);
      stash.current = null;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [edit?.id]);
  useEffect(() => { if (!edit) saveDraft(me, text); }, [me, text, edit]);
  // grow with the text, up to five lines
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    const cs = getComputedStyle(el);
    const line = parseFloat(cs.lineHeight) || 20;
    const border = el.offsetHeight - el.clientHeight; // the box includes its border
    const padY = parseFloat(cs.paddingTop) + parseFloat(cs.paddingBottom);
    el.style.height = Math.min(el.scrollHeight, line * 5 + padY) + border + 'px';
  }, [text]);

  const send = () => {
    const body = text.trim();
    if (!body) return;
    onSend(body);
    if (edit) stash.current = stash.current ?? '';
    else setText('');
    ref.current?.focus();
  };

  return (
    <div className="chat-composer">
      {above}
      <div className="chat-compose-row">
        {onAttach && (
          <button className="icon-btn chat-attach" aria-label={t.chat.attach} onClick={onAttach}><Icon name="clip" /></button>
        )}
        <textarea
          ref={ref}
          className="input chat-input"
          rows={1}
          maxLength={CHAT_MAX}
          placeholder={t.chat.placeholder}
          aria-label={t.chat.placeholder}
          value={text}
          onChange={(e) => {
            setText(e.target.value);
            if (e.target.value && !edit && Date.now() - lastTyping.current > 2000) { lastTyping.current = Date.now(); onTyping(); }
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(); }
          }}
        />
        <button className="icon-btn chat-send" aria-label={t.chat.send} disabled={!text.trim()} onMouseDown={(e) => e.preventDefault()} onClick={send}>
          <Icon name="send" />
        </button>
      </div>
    </div>
  );
}
