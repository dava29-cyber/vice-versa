// One message: mine on the right (the accent), the partner's on the left (a panel). Runs of messages from the
// same person sit close together; only the last one has the tail. Time and ticks sit inside the bubble.
// Gestures: swipe right to answer, hold (or right click) for the menu, tap twice for a ❤️.
import { useRef } from 'react';
import { Icon } from '../../components/Icon';
import { Photo } from '../../components/Photo';
import { Card } from './Card';
import { useT } from '../../i18n';
import { fmtClock } from '../../i18n/format';
import type { ChatMessage } from '../../game/types';

export const clockOf = (iso: string) => {
  const d = new Date(iso);
  return fmtClock(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
};

const SWIPE = 56;
const HOLD_MS = 450;
const DOUBLE_MS = 320;

export interface BubbleProps {
  m: ChatMessage;
  mine: boolean;
  first: boolean;
  last: boolean;
  /** my message: has the partner read it (two ticks)? */
  seen?: boolean;
  /** still on its way (a clock), or it could not be sent (Retry) */
  pending?: boolean;
  failed?: boolean;
  onRetry?: () => void;
  /** the message this one answers */
  reply?: { name: string; text: string } | null;
  onQuote?: () => void;
  /** reactions under the bubble: each emoji once, with how many and whether one is mine */
  reacts?: { emoji: string; n: number; mine: boolean }[];
  onReact?: (emoji: string) => void;
  onMenu?: () => void;
  onReply?: () => void;
  onHeart?: () => void;
  onMedia?: () => void;
}

export function Bubble(p: BubbleProps) {
  const { m, mine, first, last, seen, pending, failed, onRetry, reply, reacts } = p;
  const t = useT();
  const deleted = !!m.deleted_at;
  const ratio = m.media_w && m.media_h ? m.media_w / m.media_h : 0.75;
  const el = useRef<HTMLDivElement>(null);
  const g = useRef<{ x: number; y: number; dx: number; moved: boolean; held: boolean; timer: number } | null>(null);
  const lastTap = useRef(0);
  const skipClickUntil = useRef(0); // the click a finger gesture leaves behind is not a tap

  const settle = () => {
    const b = el.current;
    if (!b) return;
    b.style.transition = 'transform 0.18s ease-out';
    b.style.transform = '';
    window.setTimeout(() => { if (el.current) el.current.style.transition = ''; }, 200);
  };

  return (
    <div className={`bubble-row ${mine ? 'mine' : 'theirs'} ${first ? 'first' : ''} ${last ? 'last' : ''}`}>
      <div
        ref={el}
        className={`bubble ${deleted ? 'deleted' : ''} ${m.media && !m.body ? 'media-only' : ''} ${m.card_type && !deleted ? 'has-card' : ''}`}
        data-id={m.id} data-mine={String(mine)} data-first={String(first)} data-last={String(last)}
        data-pending={pending ? 'true' : undefined} data-failed={failed ? 'true' : undefined}
        onTouchStart={(e) => {
          if (e.touches.length !== 1) return;
          const touch = e.touches[0];
          const s = { x: touch.clientX, y: touch.clientY, dx: 0, moved: false, held: false, timer: 0 };
          s.timer = window.setTimeout(() => {
            if (g.current !== s || s.moved || !p.onMenu) return;
            s.held = true;
            skipClickUntil.current = Date.now() + 600;
            navigator.vibrate?.(10);
            p.onMenu();
          }, HOLD_MS);
          g.current = s;
        }}
        onTouchMove={(e) => {
          const s = g.current;
          if (!s) return;
          const dx = e.touches[0].clientX - s.x, dy = e.touches[0].clientY - s.y;
          if (!s.moved) {
            if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
            s.moved = true;
            window.clearTimeout(s.timer);
            // scrolling the list, or swiping left: not ours
            if (Math.abs(dy) > Math.abs(dx) || dx < 0 || !p.onReply) { g.current = null; return; }
          }
          s.dx = Math.max(0, Math.min(dx, 90));
          if (el.current) el.current.style.transform = `translateX(${s.dx}px)`;
        }}
        onTouchEnd={() => {
          const s = g.current;
          g.current = null;
          if (!s) return;
          window.clearTimeout(s.timer);
          if (s.dx) { settle(); skipClickUntil.current = Date.now() + 400; }
          if (s.dx > SWIPE) p.onReply?.();
        }}
        onTouchCancel={() => { if (g.current) window.clearTimeout(g.current.timer); g.current = null; settle(); }}
        onContextMenu={(e) => { if (p.onMenu) { e.preventDefault(); p.onMenu(); } }}
        onClick={() => {
          if (Date.now() < skipClickUntil.current) return;
          const now = Date.now();
          if (now - lastTap.current < DOUBLE_MS) { lastTap.current = 0; p.onHeart?.(); }
          else lastTap.current = now;
        }}
      >
        {reply && !deleted && (
          <button className="bubble-quote" onClick={(e) => { e.stopPropagation(); p.onQuote?.(); }}>
            <b>{reply.name}</b><span>{reply.text}</span>
          </button>
        )}
        {m.media && !deleted && (
          <div className="bubble-media" style={{ aspectRatio: String(ratio) }} onClick={(e) => { e.stopPropagation(); p.onMedia?.(); }}>
            <Photo path={m.media} alt={m.media_kind === 'gif' ? t.chat.gif : t.chat.photo} />
            {m.media_kind === 'gif' && <span className="bubble-gif hud">GIF</span>}
          </div>
        )}
        {m.card_type && !deleted && <Card m={m} />}
        {deleted ? <span className="bubble-text dim">{t.chat.deleted}</span> : m.body && <span className="bubble-text">{m.body}</span>}
        <span className="bubble-meta">
          {m.edited_at && !deleted && <span className="edited">{t.chat.edited}</span>}
          <span className="bubble-time">{clockOf(m.created_at)}</span>
          {mine && !deleted && (pending
            ? <Icon name="clock" size={12} className="ticks" aria-label={t.chat.sending} />
            : !failed && <span className="ticks" data-seen={String(!!seen)}><Icon name={seen ? 'check-check' : 'check'} size={13} /></span>)}
        </span>
      </div>
      {!!reacts?.length && !deleted && (
        <div className="bubble-reacts">
          {reacts.map((r) => (
            <button key={r.emoji} className={`react-chip ${r.mine ? 'mine' : ''}`} data-emoji={r.emoji} aria-pressed={r.mine}
              aria-label={r.n > 1 ? `${r.emoji} ${r.n}` : r.emoji} onClick={() => p.onReact?.(r.emoji)}>
              <span>{r.emoji}</span>{r.n > 1 && <span className="hud">{r.n}</span>}
            </button>
          ))}
        </div>
      )}
      {failed && (
        <button className="bubble-retry hud" onClick={onRetry}><Icon name="refresh" size={13} /> {t.chat.notSent} · {t.chat.retry}</button>
      )}
    </div>
  );
}
