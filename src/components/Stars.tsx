import { Star } from 'lucide-react';
import { fill, tr } from '../i18n';

/** Wanted-level style row of five stars. `label` says what they rate (urgency, difficulty). */
export function Stars({ n, size = 14, color = 'var(--gold)', label }: { n: number; size?: number; color?: string; label?: string }) {
  return (
    <span className="stars" role="img" aria-label={`${label ? label + ': ' : ''}${fill(tr().stars.outOf5, { n })}`} title={label ? `${label}: ${fill(tr().stars.outOf5, { n })}` : undefined}>
      {[0, 1, 2, 3, 4].map((i) => (
        <Star key={i} size={size} strokeWidth={2.4} className={i < n ? undefined : 'star-off'} color={i < n ? color : 'currentColor'} fill={i < n ? color : 'transparent'} />
      ))}
    </span>
  );
}
