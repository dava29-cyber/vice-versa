import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from './Icon';
import { tr } from '../i18n';

// Sheets render into the app root, fixed to the viewport, so a scrolled screen behind them
// can't push them off-screen. The field marked data-autofocus gets focus once the sheet has
// slid in, without scrolling anything.
// They close by tapping outside, the handle or the X (tall sheets), Escape, or a swipe down
// that starts while the sheet is scrolled to the top, like a native iOS sheet.
export function Sheet({ onClose, children, accent, tall, hidden }: { onClose: () => void; children: ReactNode; accent?: string; tall?: boolean; hidden?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  useEffect(() => {
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    const t = window.setTimeout(() => {
      ref.current?.querySelector<HTMLElement>('[data-autofocus]')?.focus({ preventScroll: true });
    }, reduced ? 0 : 340);
    return () => window.clearTimeout(t);
  }, []);

  // swipe down to close
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let g: { x: number; y: number; t: number; dy: number; on: boolean } | null = null;
    const start = (e: TouchEvent) => {
      const t = e.target as HTMLElement;
      if (e.touches.length !== 1 || t.closest('input, textarea, select, canvas, .maplibregl-map, [data-no-swipe]')) { g = null; return; }
      const top = !!t.closest('.sheet-top');
      if (!top && el.scrollTop > 0) { g = null; return; }
      g = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: performance.now(), dy: 0, on: false };
    };
    const move = (e: TouchEvent) => {
      if (!g) return;
      const dx = e.touches[0].clientX - g.x, dy = e.touches[0].clientY - g.y;
      if (!g.on) {
        if (Math.abs(dx) > 8 && Math.abs(dx) > Math.abs(dy)) { g = null; return; } // a sideways scroll
        if (dy < -4) { g = null; return; } // scrolling the list up
        if (dy < 8) return;
        g.on = true;
        el.style.transition = 'none';
      }
      e.preventDefault(); // no rubber band: the sheet follows the finger
      g.dy = Math.max(0, dy);
      el.style.transform = `translateY(${g.dy}px)`;
      if (wrap.current) wrap.current.style.backgroundColor = `rgba(4, 3, 10, ${0.6 * Math.max(0.2, 1 - g.dy / el.offsetHeight)})`;
    };
    const end = () => {
      if (!g || !g.on) { g = null; return; }
      const { dy, t } = g;
      g = null;
      const fast = dy > 40 && dy / Math.max(1, performance.now() - t) > 0.6;
      if (dy > Math.min(140, el.offsetHeight * 0.3) || fast) {
        el.style.transition = 'transform 0.2s cubic-bezier(0.4, 0, 1, 1)';
        el.style.transform = 'translateY(100%)';
        window.setTimeout(() => close.current(), 190);
      } else {
        el.style.transition = 'transform 0.28s cubic-bezier(0.2, 0.9, 0.2, 1)';
        el.style.transform = '';
        if (wrap.current) wrap.current.style.backgroundColor = '';
      }
    };
    el.addEventListener('touchstart', start, { passive: true });
    el.addEventListener('touchmove', move, { passive: false });
    el.addEventListener('touchend', end);
    el.addEventListener('touchcancel', end);
    return () => {
      el.removeEventListener('touchstart', start);
      el.removeEventListener('touchmove', move);
      el.removeEventListener('touchend', end);
      el.removeEventListener('touchcancel', end);
    };
  }, []);

  const sheet = (
    <div ref={wrap} className="sheet-wrap" onClick={onClose} style={hidden ? { display: 'none' } : undefined}>
      <div ref={ref} className={`sheet ${tall ? 'tall' : ''}`} role="dialog" aria-modal="true" style={{ ['--accent' as string]: accent ?? 'var(--pink)' }} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-top" onClick={onClose}>
          <div className="sheet-handle" />
          {tall && <button className="sheet-close" aria-label={tr().common.close} onClick={(e) => { e.stopPropagation(); onClose(); }}><Icon name="x" size={18} /></button>}
        </div>
        {children}
      </div>
    </div>
  );
  const root = typeof document !== 'undefined' ? document.querySelector('.app') ?? document.body : null;
  return root ? createPortal(sheet, root) : sheet;
}
