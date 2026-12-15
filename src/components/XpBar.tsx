export function XpBar({ progress, color = 'var(--sunset)', height = 6 }: { progress: number; color?: string; height?: number }) {
  return (
    <div className="xpbar" style={{ height }}>
      <div className="xpbar-fill" style={{ width: `${Math.max(2, Math.min(100, progress * 100))}%`, background: color }} />
    </div>
  );
}
