// A chat photo or GIF on the whole screen. ✕, a tap on the dark around it, or a swipe down closes it.
import { useRef } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../../components/Icon';
import { Photo } from '../../components/Photo';
import { useT } from '../../i18n';

export function MediaViewer({ path, gif, onClose }: { path: string; gif: boolean; onClose: () => void }) {
  const t = useT();
  const box = useRef<HTMLDivElement>(null);
  const start = useRef<{ y: number; dy: number } | null>(null);
  const view = (
    <div
      ref={box} className="media-viewer" role="dialog" aria-modal="true" aria-label={gif ? t.chat.gif : t.chat.photo}
      onClick={onClose}
      onTouchStart={(e) => { start.current = { y: e.touches[0].clientY, dy: 0 }; }}
      onTouchMove={(e) => {
        if (!start.current || !box.current) return;
        start.current.dy = Math.max(0, e.touches[0].clientY - start.current.y);
        box.current.style.transform = `translateY(${start.current.dy}px)`;
        box.current.style.opacity = String(Math.max(0.3, 1 - start.current.dy / 400));
      }}
      onTouchEnd={() => {
        const dy = start.current?.dy ?? 0;
        start.current = null;
        if (dy > 120) { onClose(); return; }
        if (box.current) { box.current.style.transform = ''; box.current.style.opacity = ''; }
      }}
    >
      <button className="icon-btn media-close" aria-label={t.common.close} onClick={(e) => { e.stopPropagation(); onClose(); }}><Icon name="x" /></button>
      <div className="media-frame" onClick={(e) => e.stopPropagation()}><Photo path={path} /></div>
    </div>
  );
  return createPortal(view, document.querySelector('.app') ?? document.body);
}
