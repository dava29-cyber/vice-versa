import { useState } from 'react';
import type { Profile } from '../game/types';
import { usePhotoUrl } from './Photo';

// A person's photo in their colour ring. Until the photo has really loaded — and whenever it can't (no photo, a link
// that fails, a file that is gone) — the first letter of their name shows instead, never an empty or broken image.
export function Avatar({ p, size = 44, level }: { p: Pick<Profile, 'name' | 'color' | 'avatar_path'> | null; size?: number; level?: number }) {
  const color = p?.color ?? '#888';
  const path = p?.avatar_path ?? null;
  const [failed, setFailed] = useState<string | null>(null);
  const [loaded, setLoaded] = useState<string | null>(null);
  const usable = path && failed !== path ? path : null;
  const url = usePhotoUrl(usable, () => setFailed(path));
  const photo = !!usable && !!url && loaded === usable;
  return (
    <div className="avatar" data-photo={String(photo)} style={{ width: size, height: size, ['--c' as string]: color }}>
      <div className="avatar-in">
        {!photo && <span className="display" style={{ fontSize: size * 0.48 }}>{(p?.name ?? '?').slice(0, 1)}</span>}
        {usable && url && (
          <img src={url} alt="" draggable={false} className={photo ? '' : 'avatar-loading'}
            onLoad={() => setLoaded(usable)} onError={() => setFailed(usable)} />
        )}
      </div>
      {level != null && <span className="avatar-lvl hud">{level}</span>}
    </div>
  );
}
