import { LANGS, useLang, useT } from '../i18n';

/** The three languages side by side, each written in itself. `onPick` decides where the choice is saved. */
export function LanguagePicker({ onPick }: { onPick: (code: string) => void }) {
  const t = useT();
  const current = useLang();
  return (
    <div className="seg lang-seg" role="radiogroup" aria-label={t.settings.language}>
      {LANGS.map((l) => (
        <button key={l.code} type="button" role="radio" aria-checked={current === l.code} lang={l.code}
          className={`seg-btn ${current === l.code ? 'on' : ''}`} onClick={() => onPick(l.code)}>
          {l.name}
        </button>
      ))}
    </div>
  );
}
