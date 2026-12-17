// Each person's own notification settings: which parts buzz the phone, quiet hours on their own clock,
// and what the lock screen may show. The feed always gets everything.
import { useEffect, useState } from 'react';
import { Sheet } from '../components/Sheet';
import { Icon } from '../components/Icon';
import { useStore } from '../store';
import { backend } from '../backend';
import { fill, useT } from '../i18n';
import { fmtClock } from '../i18n/format';
import { CATEGORIES } from '../game/activity';
import { DEFAULT_PREFS, type NotificationPrefs, type Preview } from '../game/types';

const PREVIEWS: Preview[] = ['full', 'safe', 'hidden'];
const PREVIEW_ICON: Record<Preview, string> = { full: 'eye', safe: 'shield', hidden: 'eye-off' };
const hh = (h: number) => fmtClock(`${String(h).padStart(2, '0')}:00`);

export function NotifySettings({ onClose }: { onClose: () => void }) {
  return <Sheet tall onClose={onClose}><NotifyBody /></Sheet>;
}

/** The settings themselves, in a sheet (from the feed) or a page (from Settings, which gives the title). */
export function NotifyBody({ page }: { page?: boolean }) {
  const t = useT();
  const s = useStore();
  const [p, setP] = useState<NotificationPrefs | null>(null);
  useEffect(() => { void backend.getNotificationPrefs().then(setP).catch(() => setP({ ...DEFAULT_PREFS })); }, []);
  const save = async (next: NotificationPrefs) => {
    setP(next);
    await s.run(async () => { await backend.saveNotificationPrefs(next); return true; });
  };
  const cats = CATEGORIES;
  return (
      <div className={`${page ? 'page-body' : 'sheet-body'} notify-settings`}>
        {!page && <div className="display" style={{ fontSize: 30 }}>{t.activity.set.title}</div>}
        <p className="dim" style={{ margin: '4px 0 14px' }}>{t.activity.set.intro}</p>
        {p && (
          <>
            <div className="section-title">{t.activity.set.push}</div>
            <div className="stack-8">
              {cats.map((c) => {
                const on = !p.off.includes(c);
                return (
                  <button key={c} className="toggle-row notify-cat" data-cat={c} role="switch" aria-checked={on}
                    onClick={() => save({ ...p, off: on ? [...p.off, c] : p.off.filter((x) => x !== c) })}>
                    <div className="grow" style={{ fontWeight: 600 }}>{t.activity.cats[c]}</div>
                    <span className={`toggle ${on ? 'on' : ''}`} />
                  </button>
                );
              })}
            </div>

            <div className="section-title">{t.activity.set.quiet}</div>
            <button className="toggle-row notify-quiet" role="switch" aria-checked={p.quiet} onClick={() => save({ ...p, quiet: !p.quiet })}>
              <Icon name="moon" />
              <div className="grow"><div style={{ fontWeight: 600 }}>{t.activity.set.quiet}</div>
                <div className="dim" style={{ fontSize: 13 }}>{fill(t.activity.set.quietHint, { from: hh(p.quiet_from), to: hh(p.quiet_to) })}</div></div>
              <span className={`toggle ${p.quiet ? 'on' : ''}`} />
            </button>
            {p.quiet && (
              <>
                <div className="row quiet-hours" style={{ gap: 10, marginTop: 8 }}>
                  <div className="field grow"><label>{t.activity.set.from}</label>
                    <select className="input quiet-from" value={p.quiet_from} onChange={(e) => save({ ...p, quiet_from: Number(e.target.value) })}>
                      {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hh(h)}</option>)}
                    </select></div>
                  <div className="field grow"><label>{t.activity.set.to}</label>
                    <select className="input quiet-to" value={p.quiet_to} onChange={(e) => save({ ...p, quiet_to: Number(e.target.value) })}>
                      {Array.from({ length: 24 }, (_, h) => <option key={h} value={h}>{hh(h)}</option>)}
                    </select></div>
                </div>
                <button className="toggle-row notify-important" style={{ marginTop: 8 }} role="switch" aria-checked={p.quiet_important} onClick={() => save({ ...p, quiet_important: !p.quiet_important })}>
                  <Icon name="alert" />
                  <div className="grow"><div style={{ fontWeight: 600 }}>{t.activity.set.quietImportant}</div>
                    <div className="dim" style={{ fontSize: 13 }}>{t.activity.set.quietImportantHint}</div></div>
                  <span className={`toggle ${p.quiet_important ? 'on' : ''}`} />
                </button>
              </>
            )}

            <div className="section-title">{t.activity.set.lock}</div>
            <div className="stack-8" role="radiogroup">
              {PREVIEWS.map((v) => (
                <button key={v} className={`card level-card preview-card ${p.preview === v ? 'on' : ''}`} data-preview={v} role="radio" aria-checked={p.preview === v} onClick={() => save({ ...p, preview: v })}>
                  <Icon name={PREVIEW_ICON[v]} />
                  <div className="grow"><div style={{ fontWeight: 600 }}>{t.activity.set.preview[v]}</div>
                    <div className="dim" style={{ fontSize: 13 }}>{t.activity.set.preview[`${v}Hint` as const]}</div></div>
                  {p.preview === v && <Icon name="check" />}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
  );
}
