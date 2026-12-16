// Held on a message: the six reactions on top, then what you can do with it.
import { createPortal } from 'react-dom';
import { Icon } from '../../components/Icon';
import { fill, useT } from '../../i18n';
import { REACTIONS, type ChatMessage } from '../../game/types';

export function MessageMenu({ m, mine, myEmoji, onReact, onReply, onCopy, onEdit, onDelete, onClose }: {
  m: ChatMessage;
  mine: boolean;
  myEmoji: string | null;
  onReact: (emoji: string) => void;
  onReply: () => void;
  onCopy?: () => void;
  onEdit?: () => void;
  onDelete?: () => void;
  onClose: () => void;
}) {
  const t = useT();
  const act = (fn: () => void) => () => { onClose(); fn(); };
  const preview = m.body || (m.media_kind === 'gif' ? t.chat.gif : m.media ? t.chat.photo : '');
  const menu = (
    <div className="msg-menu-wrap" onClick={onClose}>
      <div className={`msg-menu ${mine ? 'mine' : ''}`} role="menu" onClick={(e) => e.stopPropagation()}>
        <div className="msg-reacts">
          {REACTIONS.map((e) => (
            <button key={e} className={`msg-react ${myEmoji === e ? 'on' : ''}`} data-emoji={e} aria-pressed={myEmoji === e}
              aria-label={fill(t.chat.react, { emoji: e })} onClick={act(() => onReact(e))}>{e}</button>
          ))}
        </div>
        {preview && <div className="msg-preview">{preview}</div>}
        <div className="msg-actions">
          <button className="msg-reply" role="menuitem" onClick={act(onReply)}><Icon name="reply" size={18} />{t.chat.reply}</button>
          {onCopy && <button className="msg-copy" role="menuitem" onClick={act(onCopy)}><Icon name="copy" size={18} />{t.chat.copy}</button>}
          {onEdit && <button className="msg-edit" role="menuitem" onClick={act(onEdit)}><Icon name="edit" size={18} />{t.chat.editMsg}</button>}
          {onDelete && <button className="msg-delete" role="menuitem" onClick={act(onDelete)}><Icon name="trash" size={18} />{t.chat.deleteMsg}</button>}
        </div>
      </div>
    </div>
  );
  const root = document.querySelector('.app') ?? document.body;
  return createPortal(menu, root);
}
