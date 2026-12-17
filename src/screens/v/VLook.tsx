// Choosing V's name and look: start from a preset or build one, every part one tap away, with a live preview.
// Optional from the first moment: "Skip" keeps the classic V. The look is only a picture; it never reaches the model.
import { useState } from 'react';
import { Icon } from '../../components/Icon';
import { useT } from '../../i18n';
import {
  ACCESSORIES, DEFAULT_LOOK, HAIR_COLORS, HAIRS, NEONS, OUTFITS, SKINS, V_PRESETS, randomLook, vAvatarUrl, type VForm, type VLook,
} from '../../art/vAvatar';

export function VLookEditor({ initial, shared, first, onSave, onCancel }: {
  initial: VLook | null; shared: boolean; first: boolean;
  onSave: (look: VLook) => Promise<void> | void; onCancel: () => void;
}) {
  const all = useT();
  const t = all.v;
  const [look, setLook] = useState<VLook>(initial ?? DEFAULT_LOOK);
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<VLook>) => setLook((l) => ({ ...l, ...p, preset: undefined }));
  const save = async (l: VLook) => { setBusy(true); try { await onSave({ ...l, name: l.name.trim() || 'V' }); } finally { setBusy(false); } };

  const swatches = (label: string, colors: string[], value: number, key: keyof VLook) => (
    <div className="v-field">
      <div className="v-field-label hud">{label}</div>
      <div className="v-swatches" role="radiogroup" aria-label={label}>
        {colors.map((c, i) => (
          <button key={c} type="button" role="radio" aria-checked={value === i} aria-label={`${label} ${i + 1}`}
            className={`v-swatch ${value === i ? 'on' : ''}`} style={{ ['--c' as string]: c }} onClick={() => set({ [key]: i } as Partial<VLook>)} />
        ))}
      </div>
    </div>
  );
  const chips = <K extends string>(label: string, names: readonly K[], words: Record<K, string>, value: number, key: keyof VLook) => (
    <div className="v-field">
      <div className="v-field-label hud">{label}</div>
      <div className="v-chips" role="radiogroup" aria-label={label}>
        {names.map((n, i) => (
          <button key={n} type="button" role="radio" aria-checked={value === i} className={`v-chip ${value === i ? 'on' : ''}`} onClick={() => set({ [key]: i } as Partial<VLook>)}>{words[n]}</button>
        ))}
      </div>
    </div>
  );

  return (
    <div className="v-look" style={{ ['--neon' as string]: NEONS[look.neon] }}>
      <div className="v-look-stage">
        <img className="v-look-bust" src={vAvatarUrl(look, 10)} alt="" />
        <button type="button" className="v-dice btn ghost sm" onClick={() => setLook(randomLook(look.name))}><Icon name="dice" size={16} /> {t.random}</button>
      </div>
      <h2 className="display v-look-title">{shared ? t.lookShared : t.lookTitle}</h2>
      <p className="v-look-lead">{shared ? t.lookSharedLead : t.lookLead}</p>

      <div className="v-field">
        <label className="v-field-label hud" htmlFor="v-name">{t.name}</label>
        <input id="v-name" className="input" maxLength={20} placeholder={t.namePh} value={look.name} autoComplete="off"
          onChange={(e) => setLook((l) => ({ ...l, name: e.target.value }))} />
      </div>

      <div className="v-field">
        <div className="v-field-label hud">{t.presets}</div>
        <div className="v-presets">
          {V_PRESETS.map((p) => (
            <button key={p.id} type="button" className={`v-preset ${look.preset === p.id ? 'on' : ''}`} aria-pressed={look.preset === p.id}
              style={{ ['--c' as string]: NEONS[p.look.neon] }} onClick={() => setLook({ ...p.look, name: look.name, preset: p.id })}>
              <img src={vAvatarUrl(p.look, 4)} alt="" />
              <span>{t.presetNames[p.id as keyof typeof t.presetNames]}</span>
            </button>
          ))}
        </div>
      </div>

      <div className="v-field">
        <div className="v-field-label hud">{t.form}</div>
        <div className="seg" role="radiogroup" aria-label={t.form}>
          {(['female', 'male', 'neutral'] as VForm[]).map((f) => (
            <button key={f} type="button" role="radio" aria-checked={look.form === f} className={`seg-btn ${look.form === f ? 'on' : ''}`} onClick={() => set({ form: f })}>{t.forms[f]}</button>
          ))}
        </div>
      </div>
      {swatches(t.skin, SKINS, look.skin, 'skin')}
      {chips(t.hair, HAIRS, t.hairs, look.hair, 'hair')}
      {swatches(t.hairColor, HAIR_COLORS, look.hairColor, 'hairColor')}
      {chips(t.outfit, OUTFITS, t.outfits, look.outfit, 'outfit')}
      {chips(t.accessory, ACCESSORIES, t.accessories, look.accessory, 'accessory')}
      {swatches(t.neon, NEONS, look.neon, 'neon')}

      <div className="v-look-foot">
        <button type="button" className="btn ghost" disabled={busy} onClick={first ? () => void save({ ...DEFAULT_LOOK, preset: 'classic' }) : onCancel}>{first ? t.skip : all.common.cancel}</button>
        <button type="button" className="btn primary" disabled={busy} onClick={() => void save(look)}>{t.saveLook}</button>
      </div>
    </div>
  );
}
