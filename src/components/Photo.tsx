import { useEffect, useRef, useState } from 'react';
import { backend } from '../backend';

export function usePhotoUrl(path: string | null | undefined, onFail?: () => void) {
  const [url, setUrl] = useState<string | null>(null);
  const fail = useRef(onFail);
  fail.current = onFail;
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (path) backend.photoUrl(path).then((u) => { if (live) { if (u) setUrl(u); else fail.current?.(); } }).catch(() => { if (live) fail.current?.(); });
    return () => { live = false; };
  }, [path]);
  return url;
}

export function Photo({ path, alt = '', className, onClick }: { path: string; alt?: string; className?: string; onClick?: () => void }) {
  const url = usePhotoUrl(path);
  return url ? (
    <img src={url} alt={alt} className={className} onClick={onClick} loading="lazy" draggable={false} />
  ) : (
    <div className={`photo-loading ${className ?? ''}`} />
  );
}
