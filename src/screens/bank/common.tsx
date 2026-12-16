import { fill, tr, useT } from '../../i18n';
import { capFirst, fmtDate } from '../../i18n/format';
import { addDays } from '../../game/finance';
import type { MoneyView } from '../../game/finance';
import type { Profile, World } from '../../game/types';

export const SAVED_COLOR = '#2fa8d0';
export const OVERSPENT_COLOR = '#ef6d6d';

/** "Dec 20" this year, "Dec 20, 2027" otherwise. */
export function shortDay(d: string): string {
  return fmtDate(d, { month: 'short', day: 'numeric', ...(d.slice(0, 4) !== String(new Date().getFullYear()) ? { year: 'numeric' } : {}) });
}

/** Today · Tomorrow · Fri, Dec 20 */
export function dueLabel(day: string, today: string): string {
  if (day === today) return tr().finance.dueToday;
  if (day === addDays(today, 1)) return tr().finance.dueTomorrow;
  return capFirst(fmtDate(day, { weekday: 'short', month: 'short', day: 'numeric', ...(day.slice(0, 4) !== today.slice(0, 4) ? { year: 'numeric' } : {}) }));
}

/** Shared money, or one person's: "Shared" · "Mine" · "Aislinn's". */
export function ownerLabel(owner: string | null, world: World, uid: string): string {
  const t = tr().finance;
  if (owner == null) return t.shared;
  if (owner === uid) return t.mine;
  return fill(t.personalOf, { name: world.profiles.find((p) => p.id === owner)?.name ?? tr().bank.player });
}

export function OwnerTag({ owner, world, uid }: { owner: string | null; world: World; uid: string }) {
  return <span className={`own-tag ${owner == null ? 'shared' : owner === uid ? 'mine' : 'theirs'}`}>{ownerLabel(owner, world, uid)}</span>;
}

/** Shared or mine: who a new budget, bill or goal belongs to. Only your own or the shared ones can be yours to make. */
export function WhoseChips({ value, onChange, uid }: { value: string | null; onChange: (v: string | null) => void; uid: string }) {
  const t = useT();
  return (
    <div className="seg" role="radiogroup" aria-label={t.finance.whose}>
      {([null, uid] as const).map((o) => (
        <button key={o ?? 'shared'} role="radio" aria-checked={value === o} className={`seg-btn hud ${value === o ? 'on' : ''}`} onClick={() => onChange(o)}>
          {o == null ? t.finance.shared : t.finance.mine}
        </button>
      ))}
    </div>
  );
}

/** Together · Shared · Mine · partner's: whose money the month shows. */
export function ViewChips({ view, onChange, me, partner }: { view: MoneyView; onChange: (v: MoneyView) => void; me: Profile; partner: Profile | null }) {
  const t = useT();
  const opts: [MoneyView, string][] = [['all', t.finance.views.all], ['shared', t.finance.views.shared], [me.id, t.finance.mine]];
  if (partner) opts.push([partner.id, partner.name]);
  return (
    <div className="chips view-chips" role="radiogroup" aria-label={t.finance.viewsAria}>
      {opts.map(([v, label]) => (
        <button key={v} role="radio" aria-checked={view === v} className={`chip ${view === v ? 'on' : ''}`} onClick={() => onChange(v)}>{label}</button>
      ))}
    </div>
  );
}
