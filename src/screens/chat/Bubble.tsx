// One message: mine on the right (the accent), the partner's on the left (a panel). Runs of messages from the
// same person sit close together; only the last one has the tail. Time and ticks sit inside the bubble.
import { Icon } from '../../components/Icon';
import { Photo } from '../../components/Photo';
import { useT } from '../../i18n';
import { fmtClock } from '../../i18n/format';
import type { ChatMessage } from '../../game/types';

export const clockOf = (iso: string) => {
  const d = new Date(iso);
  return fmtClock(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
};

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
  /** reactions under the bubble: each emoji once, with how many and whether one is mine */
  reacts?: { emoji: string; n: number; mine: boolean }[];
  onReact?: (emoji: string) => void;
}

export function Bubble({ m, mine, first, last, seen, pending, failed, onRetry, reply, reacts, onReact }: BubbleProps) {
  const t = useT();
  const deleted = !!m.deleted_at;
  const ratio = m.media_w && m.media_h ? m.media_w / m.media_h : 0.75;
  return (
    <div className={`bubble-row ${mine ? 'mine' : 'theirs'} ${last ? 'last' : ''}`}>
      <div
        className={`bubble ${deleted ? 'deleted' : ''} ${m.media && !m.body ? 'media-only' : ''}`}
        data-id={m.id} data-mine={String(mine)} data-first={String(first)} data-last={String(last)}
        data-pending={pending ? 'true' : undefined} data-failed={failed ? 'true' : undefined}
      >
        {reply && !deleted && (
          <div className="bubble-reply"><b>{reply.name}</b><span>{reply.text}</span></div>
        )}
        {m.media && !deleted && (
          <div className="bubble-media" style={{ aspectRatio: String(ratio) }}>
            <Photo path={m.media} alt={m.media_kind === 'gif' ? t.chat.gif : t.chat.photo} />
            {m.media_kind === 'gif' && <span className="bubble-gif hud">GIF</span>}
          </div>
        )}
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
            <button key={r.emoji} className={`react-chip ${r.mine ? 'mine' : ''}`} data-emoji={r.emoji} aria-pressed={r.mine} onClick={() => onReact?.(r.emoji)}>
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
