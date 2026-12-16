import { useStore } from '../store';
import { Icon } from './Icon';
import { fill, useT } from '../i18n';

/** The notifications bell: in every screen's header, with the number of unread lines. */
export function Bell() {
  const t = useT();
  const s = useStore();
  const n = s.unread;
  return (
    <button className="icon-btn bell" aria-label={n ? `${t.activity.bell}, ${fill(t.activity.bellUnread, { n })}` : t.activity.bell} onClick={() => s.openActivity(true)}>
      <Icon name="bell" />
      {n > 0 && <span className="bell-badge hud" aria-hidden>{n > 9 ? '9+' : n}</span>}
    </button>
  );
}
