import { useState } from 'react';
import { ShareToChat } from '../components/ShareToChat';
import { useStore } from '../store';
import { backend } from '../backend';
import { Sheet } from '../components/Sheet';
import { Icon } from '../components/Icon';
import { askText, confirmAsk } from '../components/Confirm';
import { Stars } from '../components/Stars';
import { Avatar } from '../components/Avatar';
import { Photo } from '../components/Photo';
import { PhotoInput } from '../components/PhotoInput';
import { CAT } from '../game/categories';
import { allowedActions, approverOf, isLocked, participantsOf, rejectReasons, sentBackReason } from '../game/missionFlow';
import { playerIds } from '../game/stats';
import { timeLeftLabel, wantedStars } from '../game/wanted';
import { formatCash } from '../game/progression';
import { directionsUrl, distanceM, formatDistance } from '../lib/geo';
import { fill, useT } from '../i18n';
import { fmtDate } from '../i18n/format';

export function MissionSheet() {
  const s = useStore();
  const t = useT();
  const { world, session, openMissionId, position } = s;
  const m = world?.missions.find((x) => x.id === openMissionId);
  const [proof, setProof] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [viewPhoto, setViewPhoto] = useState(false);
  if (!m || !world || !session) return null;

  const uid = session.userId;
  const ids = playerIds(world);
  const now = Date.now();
  const c = CAT[m.category];
  const locked = isLocked(m, uid, now);
  const actions = allowedActions(m, uid, ids, now);
  const sentBack = sentBackReason(m);
  const creator = world.profiles.find((p) => p.id === m.created_by) ?? null;
  const assignees = participantsOf(m, ids).map((id) => world.profiles.find((p) => p.id === id)).filter(Boolean);
  const isParticipant = participantsOf(m, ids).includes(uid);
  const canTick = m.status === 'active' && isParticipant && !locked;
  const dist = position && m.lat != null ? distanceM(position, { lat: m.lat, lng: m.lng! }) : null;
  const close = () => { s.openMission(null); setProof(null); setNote(''); };
  const name = (id: string | null) => world.profiles.find((p) => p.id === id)?.name ?? t.common.partner;

  const doAct = async (a: Parameters<typeof s.act>[1], extra = {}) => {
    setSubmitting(true);
    await s.act(m, a, extra);
    setSubmitting(false);
    if (a !== 'accept') close();
  };

  return (
    <Sheet onClose={close} accent={locked ? '#fff' : c.color} tall>
      <div className="mission-hero" style={{ ['--c' as string]: locked ? '#9a95c0' : c.color }}>
        <div className="row" style={{ gap: 8 }}>
          <span className="cat-pill hud"><Icon name={locked ? 'lock' : c.icon} size={14} /> {m.assignee === null ? t.mission.coopHeist : c.label}</span>
          {m.is_secret && <span className="cat-pill hud ghost"><Icon name="eye" size={14} /> {t.jobs.secret}</span>}
          <span className="grow" />
          <span className="hud dim" style={{ fontSize: 11 }}>{t.jobs.urgency}</span>
          <Stars n={wantedStars(m, now)} size={14} label={t.jobs.urgency} />
        </div>
        <h2 className="display mission-title">{locked ? t.jobs.classified : m.title}</h2>
        <div className="row hud dim" style={{ fontSize: 14, gap: 12, flexWrap: 'wrap' }}>
          <span className="row" style={{ gap: 6 }}><Avatar p={creator} size={22} /> {fill(t.mission.from, { name: creator?.id === uid ? t.mission.you : creator?.name ?? t.common.partner })}</span>
          <span>→ {assignees.map((p) => (p!.id === uid ? t.mission.you : p!.name)).join(' & ')}</span>
        </div>
        {!locked && <div className="mission-share"><ShareToChat type="mission" id={m.id} title={m.title} /></div>}
      </div>

      <div className="sheet-body">
        <div className="reward-row">
          <div><div className="label">XP</div><div className="display" style={{ fontSize: 28, color: 'var(--gold)' }}>+{m.xp_reward}</div></div>
          <div><div className="label">{t.mission.cash}</div><div className="display cash" style={{ fontSize: 28 }}>+{formatCash(m.cash_reward)}</div></div>
          <div><div className="label">{t.composer.difficulty}</div><Stars n={m.difficulty} size={16} color={c.color} label={t.composer.difficulty} /></div>
          <div><div className="label">{t.mission.time}</div><div className="hud" style={{ fontSize: 17 }}>{m.status === 'completed' ? t.mission.done : timeLeftLabel(m.deadline, now)}</div></div>
        </div>
        {m.reward_text && !locked && (
          <div className="bonus card"><Icon name="gift" size={18} /> <span><span className="label">{t.mission.bonus}</span><br />{m.reward_text}</span></div>
        )}

        {locked ? (
          <div className="card classified">
            <div className="display" style={{ fontSize: 22 }}>{t.mission.classifiedTitle}</div>
            <p className="dim">
              {m.unlock_at
                ? fill(t.mission.unlocksAt, { when: fmtDate(m.unlock_at, { weekday: 'short', hour: 'numeric', minute: '2-digit' }) })
                : m.lat != null
                  ? fill(t.mission.getWithin, { r: m.radius_m }) + (dist != null ? fill(t.mission.youAreAway, { d: formatDistance(dist) }) : '')
                  : t.mission.acceptToReveal}
            </p>
          </div>
        ) : (
          <>
            {m.briefing && <p className="briefing">{m.briefing}</p>}
            {m.objectives.length > 0 && (
              <>
                <div className="section-title">{t.composer.objectives}</div>
                <div className="objectives">
                  {m.objectives.map((o) => (
                    <button key={o.id} className={`objective ${o.done ? 'done' : ''}`} disabled={!canTick} onClick={() => s.toggleObjective(m, o.id)}>
                      <span className="obj-box">{o.done && <Icon name="check" size={16} />}</span>
                      <span>{o.text}</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </>
        )}

        {m.lat != null && (m.created_by === uid || !locked || m.status === 'active') && (
          <div className="card loc-card">
            <Icon name="pin" size={22} color={c.color} />
            <div className="grow">
              <div style={{ fontWeight: 600 }}>{locked ? t.mission.markedLocation : m.place_name || t.mission.markedLocation}</div>
              <div className="dim hud" style={{ fontSize: 13 }}>{dist != null ? fill(t.mission.away, { d: formatDistance(dist) }) : t.mission.onMap}</div>
            </div>
            <a className="btn sm ghost" href={directionsUrl(m.lat, m.lng!, locked ? '' : m.place_name)} target="_blank" rel="noreferrer"><Icon name="nav" size={16} /> {t.mission.route}</a>
          </div>
        )}

        {sentBack && (
          <div className="card sent-back" role="status">
            <div className="hud sent-back-label"><Icon name="refresh" size={14} /> {t.mission.sentBack}</div>
            <div>{sentBack}</div>
          </div>
        )}
        {m.proof_path && (
          <>
            <div className="section-title">{sentBack ? t.mission.lastProof : t.mission.proof}</div>
            <div className="proof">
              <Photo path={m.proof_path} className="proof-img" onClick={() => setViewPhoto(true)} />
              {m.proof_note && !sentBack && <div className="proof-note">“{m.proof_note}” <span className="dim">— {name(m.submitted_by)}</span></div>}
            </div>
          </>
        )}

        {m.status === 'review' && approverOf(m, ids) !== uid && (
          <div className="card hud dim center">{fill(t.mission.waitingSignoff, { name: name(approverOf(m, ids)) })}</div>
        )}
        {m.status === 'offered' && m.created_by === uid && (
          <div className="card hud dim center">{fill(t.mission.waitingAccept, { names: assignees.map((p) => p!.name).join(' & ') })}</div>
        )}

        {actions.includes('complete') && (
          <div className="complete-box">
            <div className="section-title">{m.requires_proof ? t.mission.submitProof : t.mission.finish}</div>
            <PhotoInput value={proof} onChange={setProof} label={m.requires_proof ? t.mission.takePhoto : t.mission.addPhoto} />
            <textarea className="input" style={{ minHeight: 64, marginTop: 10 }} placeholder={t.mission.addNote} value={note} onChange={(e) => setNote(e.target.value)} />
          </div>
        )}

        <div className="sheet-actions">
          {actions.includes('accept') && <button className="btn good grow" disabled={submitting} onClick={() => doAct('accept')}><Icon name="check" /> {t.mission.accept}</button>}
          {actions.includes('decline') && <button className="btn bad" disabled={submitting} onClick={() => void confirmAsk({ title: t.mission.declineTitle, body: t.mission.partnerTold, ok: t.mission.declineOk }).then((ok) => { if (ok) void doAct('decline'); })}>{t.mission.decline}</button>}
          {actions.includes('complete') && (
            <button className="btn primary grow" disabled={submitting || (m.requires_proof && !proof)} onClick={() => doAct('complete', { proofPath: proof, note })}>
              {m.requires_proof ? t.mission.submitReview : t.mission.complete}
            </button>
          )}
          {actions.includes('approve') && <button className="btn good grow" disabled={submitting} onClick={() => doAct('approve')}><Icon name="check" /> {t.mission.approve}</button>}
          {actions.includes('reject') && <button className="btn bad" disabled={submitting} onClick={() => void askText({ title: t.mission.rejectTitle, body: fill(t.mission.rejectBody, { name: name(m.submitted_by) }), ok: t.mission.rejectOk, input: { label: t.mission.rejectLabel, placeholder: t.mission.rejectPlaceholder, suggestions: rejectReasons() } }).then((why) => { if (why !== null) void doAct('reject', { note: why || t.mission.rejectDefault }); })}>{t.mission.reject}</button>}
          {actions.includes('cancel') && <button className="btn ghost" disabled={submitting} onClick={() => void confirmAsk({ title: t.mission.cancelTitle, body: t.mission.partnerTold, ok: t.mission.cancelOk }).then((ok) => { if (ok) void doAct('cancel'); })}>{t.mission.cancelOk}</button>}
          {m.created_by === uid && ['cancelled', 'declined', 'failed'].includes(m.status) && (
            <button className="btn ghost" onClick={() => { s.openComposer({ ...m, deadline: null }); close(); }}><Icon name="refresh" size={16} /> {t.mission.sendAgain}</button>
          )}
          {m.created_by === uid && m.status !== 'completed' && (
            <button className="btn ghost" aria-label={t.common.delete} onClick={async () => { if (await confirmAsk({ title: t.mission.deleteTitle, body: t.mission.deleteBody, ok: t.common.delete })) { await s.run(() => backend.deleteMission(m.id)); close(); } }}><Icon name="trash" size={18} /></button>
          )}
        </div>
      </div>
      {viewPhoto && m.proof_path && (
        <div className="lightbox" onClick={() => setViewPhoto(false)}><Photo path={m.proof_path} /></div>
      )}
    </Sheet>
  );
}
