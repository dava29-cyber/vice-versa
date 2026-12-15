import type { Profile } from '../game/types';
import { Photo } from './Photo';

export function Avatar({ p, size = 44, level }: { p: Pick<Profile, 'name' | 'color' | 'avatar_path'> | null; size?: number; level?: number }) {
  const color = p?.color ?? '#888';
  return (
    <div className="avatar" style={{ width: size, height: size, ['--c' as string]: color }}>
      <div className="avatar-in">
        {p?.avatar_path ? (
          <Photo path={p.avatar_path} alt="" />
        ) : (
          <span className="display" style={{ fontSize: size * 0.48 }}>{(p?.name ?? '?').slice(0, 1)}</span>
        )}
      </div>
      {level != null && <span className="avatar-lvl hud">{level}</span>}
    </div>
  );
}
