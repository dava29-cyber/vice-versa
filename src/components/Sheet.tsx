import { useEffect, type ReactNode } from 'react';

export function Sheet({ onClose, children, accent, tall }: { onClose: () => void; children: ReactNode; accent?: string; tall?: boolean }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet-wrap" onClick={onClose}>
      <div className={`sheet ${tall ? 'tall' : ''}`} style={{ ['--accent' as string]: accent ?? 'var(--pink)' }} onClick={(e) => e.stopPropagation()}>
        <div className="sheet-handle" onClick={onClose} />
        {children}
      </div>
    </div>
  );
}
