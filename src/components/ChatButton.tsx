import { useStore } from '../store';
import { Icon } from './Icon';
import { fill, useT } from '../i18n';

/** The chat: in every screen's header next to the bell, with the number of the partner's unread messages. */
export function ChatButton() {
  const t = useT();
  const s = useStore();
  const n = s.chatUnread;
  if (!s.partner) return null; // nobody to write to yet
  return (
    <button className="icon-btn chat-btn" aria-label={n ? `${t.chat.open}, ${fill(t.chat.openUnread, { n })}` : t.chat.open} onClick={() => s.openChat(true)}>
      <Icon name="chat" />
      {n > 0 && <span className="bell-badge chat-badge hud" aria-hidden>{n > 9 ? '9+' : n}</span>}
    </button>
  );
}
