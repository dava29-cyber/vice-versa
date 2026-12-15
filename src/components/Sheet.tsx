import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

// Sheets render into the app root, fixed to the viewport, so a scrolled screen behind them
// can't push them off-screen. The field marked data-autofocus gets focus once the sheet has
// slid in, without scrolling anything.
export function Sheet({ onClose, children, accent, tall }: { onClose: () => void; children: ReactNode; accent?: string; tall?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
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
  const sheet = (
    <div className="sheet-wrap" onClick={onClose}>
      <div ref={ref} className={`sheet ${tall ? 'tall' : ''}`} role="dialog" aria-modal="true" style={{ ['--accent' as string]: accent ?? 'var(--pink)' }} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" onClick={onClose} />
        {children}
      </div>
    </div>
  );
  const root = typeof document !== 'undefined' ? document.querySelector('.app') ?? document.body : null;
  return root ? createPortal(sheet, root) : sheet;
}
