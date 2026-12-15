import { Star } from 'lucide-react';

/** Wanted-level style row of five stars. */
export function Stars({ n, size = 14, color = 'var(--gold)' }: { n: number; size?: number; color?: string }) {
  return (
    <span className="stars" aria-label={`${n} of 5`}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Star key={i} size={size} strokeWidth={2.4} color={i < n ? color : 'rgba(255,255,255,.22)'} fill={i < n ? color : 'transparent'} />
      ))}
    </span>
  );
}
