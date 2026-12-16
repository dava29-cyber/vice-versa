import { useRef, useState } from 'react';
import { backend } from '../backend';
import { compressImage } from '../lib/image';
import { Icon } from './Icon';
import { friendlyError } from '../lib/errors';
import { markBusy } from '../lib/updateGate';
import { useT } from '../i18n';

/** Big "take photo" button: opens the iPhone camera or library, compresses, uploads, returns the stored path. */
export function PhotoInput({ value, onChange, label, maxDim = 1600 }: {
  value: string | null; onChange: (path: string | null) => void; label?: string; maxDim?: number;
}) {
  const t = useT();
  const ref = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [preview, setPreview] = useState<string | null>(null);
  const [err, setErr] = useState('');
  return (
    <div className="photo-input">
      <input ref={ref} type="file" accept="image/*" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        setBusy(true); setErr('');
        const done = markBusy();
        try {
          const blob = await compressImage(f, maxDim);
          setPreview(URL.createObjectURL(blob));
          onChange(await backend.uploadPhoto(blob));
        } catch (x) {
          setErr(friendlyError(x)); setPreview(null); onChange(null);
        } finally { setBusy(false); done(); }
      }} />
      {preview && value ? (
        <div className="photo-preview">
          <img src={preview} alt="" />
          <button className="icon-btn" onClick={() => { setPreview(null); onChange(null); }}><Icon name="x" /></button>
        </div>
      ) : (
        <button className="photo-drop" onClick={() => ref.current?.click()} disabled={busy}>
          <Icon name="cam" size={28} />
          <span className="hud">{busy ? t.photo.uploading : label ?? t.photo.addProof}</span>
        </button>
      )}
      {err && <div className="err">{err}</div>}
    </div>
  );
}
