// «Share to chat»: sends a live card of something (a plan, a place, a memory…) to the partner, with an optional
// caption. Hidden when there is no partner yet, or when the thing can't be shared (private, secret, gone).
import { Icon } from './Icon';
import { askText } from './Confirm';
import { useStore } from '../store';
import { backend } from '../backend';
import { fill, useT } from '../i18n';
import { cardTarget } from '../game/chat';
import type { CardType } from '../game/types';

export function ShareToChat({ type, id, title, className = '' }: { type: CardType; id: string; title: string; className?: string }) {
  const t = useT();
  const s = useStore();
  if (!s.world || !s.partner || !cardTarget(type, id, s.world)) return null;
  const share = async () => {
    const caption = await askText({
      title: fill(t.chat.shareTitle, { title }), ok: t.chat.shareSend, tone: 'primary',
      input: { label: t.chat.shareCaption, placeholder: t.chat.shareCaptionPh, max: 500, className: 'share-caption' },
    });
    if (caption === null) return;
    const sent = await s.run(async () => {
      await backend.sendChat({ card_type: type, card_id: id, body: caption, client_id: crypto.randomUUID() });
      return true;
    });
    if (sent) s.toast(t.chat.shared, 'good', { label: t.chat.openChat, run: () => s.openChat(true) });
  };
  if (className.includes('icon-only')) {
    return <button className={`icon-btn share-chat ${className}`} aria-label={t.chat.share} onClick={() => void share()}><Icon name="send" size={18} /></button>;
  }
  return (
    <button className={`btn sm ghost share-chat ${className}`} onClick={() => void share()}>
      <Icon name="send" size={16} /> {t.chat.share}
    </button>
  );
}
