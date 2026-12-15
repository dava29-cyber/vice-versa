import { useEffect, useState } from 'react';
import { backend } from '../backend';

export function usePhotoUrl(path: string | null | undefined) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    setUrl(null);
    if (path) backend.photoUrl(path).then((u) => live && setUrl(u)).catch(() => {});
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
