// Search the chat: what you type is looked up on the server (300 ms after you stop), newest first.
import { useEffect, useState } from 'react';
import { backend } from '../../backend';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n';
import { fmtShortDay } from '../../i18n/format';
import type { ChatMessage } from '../../game/types';
import { clockOf } from './Bubble';

/** A piece of the text around what was found. */
function around(text: string, q: string): string {
  const i = text.toLowerCase().indexOf(q.toLowerCase());
  if (i < 0 || text.length <= 90) return text.slice(0, 90);
  const from = Math.max(0, i - 30);
  return (from > 0 ? '…' : '') + text.slice(from, from + 90) + (from + 90 < text.length ? '…' : '');
}

export function SearchBar({ onClose, onPick, nameOf }: { onClose: () => void; onPick: (id: string) => void; nameOf: (id: string | null) => string }) {
  const t = useT();
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<ChatMessage[] | null>(null);
  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) { setHits(null); return; }
    let live = true;
    const timer = window.setTimeout(() => {
      backend.searchChat(query).then((h) => { if (live) setHits(h); }).catch(() => { if (live) setHits([]); });
    }, 300);
    return () => { live = false; window.clearTimeout(timer); };
  }, [q]);
  return (
    <>
      <div className="chat-searchbar">
        <Icon name="search" size={18} />
        <input className="input chat-search-input" autoFocus value={q} maxLength={100} placeholder={t.chat.searchPlaceholder}
          aria-label={t.chat.search} onChange={(e) => setQ(e.target.value)} />
        <button className="icon-btn sm chat-search-close" aria-label={t.chat.closeSearch} onClick={onClose}><Icon name="x" size={18} /></button>
      </div>
      {hits && (
        <div className="chat-hits">
          {hits.length === 0 && <div className="dim chat-nohits">{t.chat.noHits}</div>}
          {hits.map((m) => (
            <button key={m.id} className="search-hit" onClick={() => onPick(m.id)}>
              <span className="hit-who hud">{nameOf(m.sender)} · {fmtShortDay(m.created_at)}, {clockOf(m.created_at)}</span>
              <span className="hit-text">{around(m.body, q.trim())}</span>
            </button>
          ))}
        </div>
      )}
    </>
  );
}
