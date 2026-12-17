import { useEffect, useState } from 'react';
import { useBusy } from '../lib/useBusy';
import { useStore } from '../store';
import { CATEGORIES, CAT } from '../game/categories';
import { missionRewards } from '../game/progression';
import { randomIdea } from '../game/ideas';
import type { Category, Objective } from '../game/types';
import type { NewMission } from '../backend';
import { Icon } from '../components/Icon';
import { Star } from 'lucide-react';
import { placeIcon } from '../game/places';
import { sfx } from '../lib/sound';
import { fill, intl, plural, type Dict, useT } from '../i18n';
import { GameCash } from '../components/ui';

type SecretMode = 'arrive' | 'time' | 'accept';

const at = (d: Date, h: number, m = 0) => { const x = new Date(d); x.setHours(h, m, 0, 0); return x; };
function quickDeadlines(): { key: keyof Dict['composer']['quick']; date: Date | null }[] {
  const now = new Date();
  const tonight = now.getHours() >= 21 ? new Date(now.getTime() + 3 * 3600_000) : at(now, 23, 0);
  const tomorrow = at(new Date(now.getTime() + 86_400_000), 20);
  const sunday = new Date(now); sunday.setDate(now.getDate() + ((7 - now.getDay()) % 7 || 7));
  return [
    { key: 'tonight', date: tonight },
    { key: 'tomorrow', date: tomorrow },
    { key: 'weekend', date: at(sunday, 20) },
    { key: 'week', date: at(new Date(now.getTime() + 7 * 86_400_000), 20) },
    { key: 'none', date: null },
  ];
}
const toLocalInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export function Composer() {
  const t = useT();
  const s = useStore();
  const { composer, partner, pickLocation, position } = s;
  const preset = composer.preset ?? {};
  const [category, setCategory] = useState<Category>(preset.category ?? 'romance');
  const [title, setTitle] = useState(preset.title ?? '');
  const [briefing, setBriefing] = useState(preset.briefing ?? '');
  const [difficulty, setDifficulty] = useState(preset.difficulty ?? 2);
  const [coop, setCoop] = useState(preset.assignee === null || preset.category === 'heist');
  const [objectives, setObjectives] = useState<Objective[]>(preset.objectives?.map((o) => ({ ...o, done: false })) ?? []);
  const [newObj, setNewObj] = useState('');
  const [deadline, setDeadline] = useState<Date | null>(preset.deadline ? new Date(preset.deadline) : quickDeadlines()[1].date);
  const [loc, setLoc] = useState<{ lat: number; lng: number; name: string } | null>(
    preset.lat != null && preset.lng != null ? { lat: preset.lat, lng: preset.lng, name: preset.place_name ?? '' } : null,
  );
  const [radius, setRadius] = useState(preset.radius_m ?? 150);
  const [secret, setSecret] = useState(preset.is_secret ?? false);
  const [secretMode, setSecretMode] = useState<SecretMode>('arrive');
  const [unlockAt, setUnlockAt] = useState<Date>(at(new Date(Date.now() + 86_400_000), 18));
  const [proof, setProof] = useState(preset.requires_proof ?? true);
  const [reward, setReward] = useState(preset.reward_text ?? '');
  const [sending, setSending] = useState(false);
  const [, guard] = useBusy();
  const [picking, setPicking] = useState(false);

  useEffect(() => { if (category === 'heist') setCoop(true); }, [category]);

  const r = missionRewards(difficulty);
  const c = CAT[category];

  const surprise = () => {
    const idea = randomIdea(category);
    sfx.cash();
    setTitle(idea.title);
    setBriefing(idea.briefing);
    setDifficulty(idea.difficulty);
    setObjectives(idea.objectives.map((t, i) => ({ id: String(i), text: t, done: false })));
    if (idea.reward) setReward(idea.reward);
  };

  const addObjective = () => {
    if (!newObj.trim()) return;
    setObjectives((o) => [...o, { id: crypto.randomUUID?.() ?? String(Date.now()), text: newObj.trim(), done: false }]);
    setNewObj('');
  };

  const choosePlace = async () => {
    setPicking(true);
    const p = await pickLocation(loc ?? position);
    setPicking(false);
    if (p) setLoc(p);
  };

  const problems: string[] = [];
  if (!partner) problems.push(t.composer.noPartner);
  if (!title.trim()) problems.push(t.composer.noTitle);
  if (secret && secretMode === 'arrive' && !loc) problems.push(t.composer.secretNeedsPlace);

  const send = () => guard(async () => {
    if (problems.length || !partner) return;
    setSending(true);
    const m: NewMission = {
      assignee: coop ? null : partner.id,
      category,
      title: title.trim(),
      briefing: briefing.trim(),
      difficulty,
      xp_reward: r.xp,
      cash_reward: r.cash,
      reward_text: reward.trim(),
      objectives: newObj.trim() ? [...objectives, { id: 'last', text: newObj.trim(), done: false }] : objectives,
      lat: loc?.lat ?? null,
      lng: loc?.lng ?? null,
      place_name: loc?.name ?? '',
      radius_m: radius,
      deadline: deadline ? deadline.toISOString() : null,
      is_secret: secret,
      unlock_at: secret && secretMode === 'time' ? unlockAt.toISOString() : null,
      requires_proof: proof,
    };
    const ok = await s.createMission(m, composer.fromTask);
    setSending(false);
    if (ok) s.closeComposer(); // on failure the draft stays, so nothing typed is lost
  });

  return (
    <div className="composer" style={{ display: picking ? 'none' : 'flex', ['--c' as string]: c.color }}>
      <div className="composer-head">
        <button className="icon-btn" onClick={s.closeComposer} aria-label={t.common.close}><Icon name="x" /></button>
        <div className="grow center">
          <div className="hud dim" style={{ fontSize: 12 }}>{coop ? t.composer.forBoth : fill(t.composer.forPartner, { name: partner?.name ?? t.common.partner })}</div>
          <div className="display" style={{ fontSize: 28 }}>{t.composer.title}</div>
        </div>
        <button className="icon-btn" onClick={surprise} aria-label={t.composer.surprise}><Icon name="dice" /></button>
      </div>

      <div className="composer-body">
        <div className="cat-grid">
          {CATEGORIES.map((cat) => (
            <button key={cat.id} className={`cat-tile ${category === cat.id ? 'on' : ''}`} style={{ ['--c' as string]: cat.color }} onClick={() => { sfx.tap(); setCategory(cat.id); }}>
              <Icon name={cat.icon} size={22} />
              <span className="hud">{cat.label}</span>
            </button>
          ))}
        </div>

        <button className="surprise hud" onClick={surprise}><Icon name="dice" size={18} /> {fill(t.composer.surpriseCat, { cat: c.label.toLocaleLowerCase(intl()) })}</button>

        <div className="field">
          <label>{t.composer.missionTitle}</label>
          <input className="input display-input" maxLength={60} placeholder={t.composer.titlePlaceholder} value={title} onChange={(e) => setTitle(e.target.value)} />
        </div>
        <div className="field">
          <label>{t.composer.briefing}</label>
          <textarea className="input" maxLength={600} placeholder={t.composer.briefingPlaceholder} value={briefing} onChange={(e) => setBriefing(e.target.value)} />
        </div>

        <div className="field">
          <label>{t.composer.objectives}</label>
          <div className="col" style={{ gap: 6 }}>
            {objectives.map((o, i) => (
              <div key={o.id} className="obj-edit">
                <span className="hud dim">{i + 1}</span>
                <span className="grow">{o.text}</span>
                <button onClick={() => setObjectives((x) => x.filter((y) => y.id !== o.id))} aria-label={t.composer.remove}><Icon name="x" size={16} /></button>
              </div>
            ))}
            <div className="row">
              <input className="input grow" placeholder={t.composer.addObjective} value={newObj} onChange={(e) => setNewObj(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && addObjective()} />
              <button className="btn" onClick={addObjective} aria-label={t.composer.addObjectiveAria}><Icon name="plus" /></button>
            </div>
          </div>
        </div>

        <div className="field">
          <label>{t.composer.difficulty}</label>
          <div className="row diff-row">
            {[1, 2, 3, 4, 5].map((d) => (
              <button key={d} className="diff-star" onClick={() => { sfx.tap(); setDifficulty(d); }} aria-label={plural(t.composer.stars, d)}>
                <Star size={30} strokeWidth={2.4} className={d <= difficulty ? undefined : 'star-off'} color={d <= difficulty ? c.color : 'currentColor'} fill={d <= difficulty ? c.color : 'transparent'} />
              </button>
            ))}
          </div>
          <div className="row hud" style={{ gap: 14, fontSize: 16 }}>
            <span style={{ color: 'var(--gold)' }}>+{r.xp} XP</span>
            <GameCash n={r.cash} sign="+" />
            <span className="dim">{coop ? t.composer.each : fill(t.composer.forName, { name: partner?.name ?? t.common.partner })}</span>
          </div>
        </div>

        <div className="field">
          <label>{t.composer.who}</label>
          <div className="chips">
            <button className={`chip ${!coop ? 'on' : ''}`} onClick={() => setCoop(false)} disabled={category === 'heist'}>{fill(t.composer.solo, { name: partner?.name ?? t.common.partner })}</button>
            <button className={`chip ${coop ? 'on' : ''}`} onClick={() => setCoop(true)}><Icon name="users" size={15} /> {t.composer.coop}</button>
          </div>
        </div>

        <div className="field">
          <label>{t.composer.deadline}</label>
          <div className="chips">
            {quickDeadlines().map((q) => (
              <button key={q.key} className={`chip ${(q.date === null ? deadline === null : deadline && Math.abs(deadline.getTime() - q.date.getTime()) < 60_000) ? 'on' : ''}`} onClick={() => setDeadline(q.date)}>{t.composer.quick[q.key]}</button>
            ))}
          </div>
          <input type="datetime-local" className="input" value={deadline ? toLocalInput(deadline) : ''} onChange={(e) => setDeadline(e.target.value ? new Date(e.target.value) : null)} />
        </div>

        <div className="field">
          <label>{t.composer.location}</label>
          {loc ? (
            <div className="card loc-card">
              <Icon name="pin" size={22} color={c.color} />
              <div className="grow"><div style={{ fontWeight: 600 }}>{loc.name || t.composer.droppedPin}</div>
                <input className="input" style={{ minHeight: 38, padding: '6px 10px', marginTop: 6 }} value={loc.name} placeholder={t.composer.namePlace} onChange={(e) => setLoc({ ...loc, name: e.target.value })} />
              </div>
              <button className="icon-btn" onClick={() => setLoc(null)} aria-label={t.composer.removeLocation}><Icon name="x" size={18} /></button>
            </div>
          ) : (
            <div className="row">
              <button className="btn ghost grow" onClick={choosePlace}><Icon name="pin" size={18} /> {t.composer.pickOnMap}</button>
              {position && <button className="btn ghost" onClick={() => setLoc({ ...position, name: t.composer.here })}><Icon name="locate" size={18} /> {t.composer.here}</button>}
            </div>
          )}
          {!loc && (s.world?.places.length ?? 0) > 0 && (
            <div className="chips place-chips">
              <span className="hud dim" style={{ fontSize: 12, alignSelf: 'center' }}>{t.composer.yourPlaces}</span>
              {s.world!.places.map((pl) => (
                <button key={pl.id} className="chip place-chip" style={{ ['--c' as string]: s.world!.profiles.find((p) => p.id === pl.user_id)?.color }}
                  onClick={() => setLoc({ lat: pl.lat, lng: pl.lng, name: pl.name })}>
                  <Icon name={placeIcon(pl.kind)} size={14} /> {pl.name}
                </button>
              ))}
            </div>
          )}
          {loc && (
            <div className="row hud dim" style={{ fontSize: 14 }}>
              {t.composer.arrivalZone}
              {[75, 150, 400].map((x) => <button key={x} className={`chip ${radius === x ? 'on' : ''}`} onClick={() => setRadius(x)}>{fill(t.composer.meters, { n: x })}</button>)}
            </div>
          )}
        </div>

        <div className="field">
          <label>{t.composer.rules}</label>
          <div className="toggle-row" onClick={() => setProof(!proof)}>
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.composer.proof}</div><div className="dim" style={{ fontSize: 14 }}>{t.composer.proofHint}</div></div>
            <span className={`toggle ${proof ? 'on' : ''}`} />
          </div>
          <div className="toggle-row" onClick={() => setSecret(!secret)}>
            <div className="grow"><div style={{ fontWeight: 600 }}>{t.composer.secret}</div><div className="dim" style={{ fontSize: 14 }}>{t.composer.secretHint}</div></div>
            <span className={`toggle ${secret ? 'on' : ''}`} />
          </div>
          {secret && (
            <div className="col" style={{ gap: 8, paddingLeft: 4 }}>
              <div className="chips">
                <button className={`chip ${secretMode === 'arrive' ? 'on' : ''}`} onClick={() => setSecretMode('arrive')}>{t.composer.revealArrive}</button>
                <button className={`chip ${secretMode === 'time' ? 'on' : ''}`} onClick={() => setSecretMode('time')}>{t.composer.revealTime}</button>
                <button className={`chip ${secretMode === 'accept' ? 'on' : ''}`} onClick={() => setSecretMode('accept')}>{t.composer.revealAccept}</button>
              </div>
              {secretMode === 'time' && <input type="datetime-local" className="input" value={toLocalInput(unlockAt)} onChange={(e) => e.target.value && setUnlockAt(new Date(e.target.value))} />}
            </div>
          )}
        </div>

        <div className="field">
          <label>{t.composer.bonus}</label>
          <input className="input" maxLength={120} placeholder={t.composer.bonusPlaceholder} value={reward} onChange={(e) => setReward(e.target.value)} />
        </div>

        {problems.length > 0 && title && <div className="err">{problems[0]}</div>}
      </div>

      <div className="composer-foot">
        <button className="btn primary block" disabled={sending || problems.length > 0} onClick={send}>
          <Icon name="send" size={18} /> {sending ? t.composer.sending : secret ? t.composer.sendSecret : t.composer.send}
        </button>
      </div>
    </div>
  );
}
