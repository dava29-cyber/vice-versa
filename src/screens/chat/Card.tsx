// Something shared in the chat (a plan, a mission, a place…), drawn live from the world: it shows where things
// stand now, not when it was sent. An answer that belongs to me sits right on the card (a date invitation, a
// mission offered to me); anything else opens where it lives. A deleted object says so.
import type { ReactNode } from 'react';
import { Icon } from '../../components/Icon';
import { XpBar } from '../../components/XpBar';
import { useStore } from '../../store';
import { fill, useT } from '../../i18n';
import { cardTarget } from '../../game/chat';
import { CAT } from '../../game/categories';
import { placeIcon } from '../../game/places';
import { whenLabel } from '../../game/calendar';
import { goalView } from '../../game/finance';
import { decisionStage } from '../../game/decisions';
import { dayKey } from '../../game/stats';
import { fmtDate } from '../../i18n/format';
import { MEMORY_ICON } from '../memoryIcons';
import { InviteAnswer } from '../ActivitySheet';
import type { CardType, ChatMessage } from '../../game/types';

const ICON: Record<CardType, string> = {
  plan: 'calendar', mission: 'target', place: 'pin', memory: 'camera', game: 'game', gift: 'gift', goal: 'piggy', decision: 'scale', future: 'star',
};

interface View { icon: string; title: string; sub?: string; extra?: ReactNode; action?: ReactNode }

export function Card({ m }: { m: ChatMessage }) {
  const t = useT();
  const s = useStore();
  const w = s.world;
  const me = s.me?.id ?? '';
  const type = m.card_type as CardType;
  const id = m.card_id ?? '';
  const target = w && id ? cardTarget(type, id, w) : null;
  if (!w || !target) {
    return (
      <div className="chat-card gone" data-type={type}>
        <span className="chat-card-ico"><Icon name="x" size={16} /></span>
        <span className="chat-card-gone">{t.activity.gone}</span>
      </div>
    );
  }
  const partner = w.profiles.find((p) => p.id !== me && p.crew_id === w.crew.id);
  const nameOf = (uid: string | null | undefined) => w.profiles.find((p) => p.id === uid)?.name ?? t.common.partner;
  const open = () => { s.openChat(false); s.go(target); };
  const openBtn = <button className="btn sm ghost card-open" onClick={open}>{t.chat.cardOpen}</button>;
  let v: View = { icon: ICON[type], title: '' };

  switch (type) {
    case 'plan': {
      const e = w.events.find((x) => x.id === id)!;
      const asked = e.invitee === me && e.invite === 'pending';
      const chip = e.invite && e.invitee !== me
        ? <div className={`invite-chip hud ${e.invite}`}>{fill(e.invite === 'pending' ? t.calendar.invitePending : e.invite === 'yes' ? t.calendar.inviteSaidYes : t.calendar.inviteSaidNo, { name: nameOf(e.invitee) })}</div>
        : null;
      // asked and not answered: the answer is the action; answered (or not asked): the answer line, then Open
      const answer = e.invitee === me && e.invite ? <InviteAnswer eventId={e.id} /> : null;
      v = { icon: 'calendar', title: e.title, sub: whenLabel(e.day, e.at_time), extra: chip, action: asked ? answer : <>{answer}{openBtn}</> };
      break;
    }
    case 'mission': {
      const x = w.missions.find((y) => y.id === id)!;
      const offeredToMe = x.status === 'offered' && x.assignee === me && x.created_by !== me;
      v = {
        icon: CAT[x.category]?.icon ?? 'target', title: x.title, sub: t.jobs.status[x.status],
        action: offeredToMe
          ? <div className="row" style={{ gap: 8 }}><button className="btn sm primary card-accept" onClick={() => void s.act(x, 'accept')}>{t.chat.cardAccept}</button>{openBtn}</div>
          : openBtn,
      };
      break;
    }
    case 'place': {
      const p = w.places.find((y) => y.id === id)!;
      v = { icon: placeIcon(p.kind), title: p.name, sub: p.address && p.address !== p.name ? p.address : undefined, action: openBtn };
      break;
    }
    case 'memory': {
      const x = w.memories.find((y) => y.id === id)!;
      v = { icon: MEMORY_ICON[x.kind] ?? 'camera', title: x.title, sub: fmtDate(x.day, { month: 'short', day: 'numeric', year: 'numeric' }), action: openBtn };
      break;
    }
    case 'game': {
      const g = w.games.find((y) => y.id === id)!;
      const sub = g.status !== 'active' ? undefined : g.turn === me ? t.arcade.yourTurn : g.turn ? fill(t.arcade.theirTurn, { name: nameOf(g.turn) }) : undefined;
      v = { icon: 'game', title: t.chat.cardTypes.game, sub, action: openBtn };
      break;
    }
    case 'gift': {
      const g = w.gifts.find((y) => y.id === id)!;
      v = { icon: 'gift', title: g.text, action: openBtn };
      break;
    }
    case 'goal': {
      const g = w.goals.find((y) => y.id === id)!;
      const gv = goalView(g, w, dayKey(Date.now()));
      v = { icon: 'piggy', title: g.title || t.bank.savingsGoal, sub: `${Math.round(gv.pct * 100)}%`, extra: <XpBar progress={gv.pct} height={6} />, action: openBtn };
      break;
    }
    case 'decision': {
      const d = w.decisions.find((y) => y.id === id)!;
      const stage = decisionStage(d, me, partner?.id ?? null);
      const final = d.final_option_id ? w.decisionOptions.find((o) => o.id === d.final_option_id)?.title : null;
      v = { icon: 'scale', title: d.title, sub: stage === 'decided' && final ? `${t.decide.decided}: ${final}` : fill(t.decide.stages[stage], { name: partner?.name ?? t.common.partner }), action: openBtn };
      break;
    }
    case 'future': {
      const f = w.futures.find((y) => y.id === id)!;
      v = { icon: f.icon || 'star', title: f.title, action: openBtn };
      break;
    }
  }

  return (
    <div className="chat-card" data-type={type}>
      <div className="chat-card-head">
        <span className="chat-card-ico"><Icon name={v.icon} size={18} /></span>
        <div className="grow" style={{ minWidth: 0 }}>
          <div className="chat-card-kind hud">{t.chat.cardTypes[type]}</div>
          <div className="chat-card-title">{v.title}</div>
          {v.sub && <div className="chat-card-sub">{v.sub}</div>}
        </div>
      </div>
      {v.extra}
      {v.action && <div className="chat-card-actions">{v.action}</div>}
    </div>
  );
}
