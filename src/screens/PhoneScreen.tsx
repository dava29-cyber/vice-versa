// The Phone tab, an in-game smartphone: the status line, my player card, today, six apps as voxel tiles, and two
// rows for my places and the rewards. Settings sit behind the gear; places and rewards open their own sheets.
import { useEffect, useMemo, useState } from 'react';
import { useStore } from '../store';
import { Avatar } from '../components/Avatar';
import { Icon } from '../components/Icon';
import { GameCash, Group, IconButton, Row } from '../components/ui';
import { XpBar } from '../components/XpBar';
import { arcadeNews } from '../arcade/news';
import { hubIcon, type HubKind } from '../art/hubIcons';
import { daysTogether, dayKey } from '../game/stats';
import { rankTitle } from '../game/progression';
import { todoGroups } from '../game/planner';
import { todayPlan } from '../game/dashboard';
import { waitingOnMe } from '../game/decisions';
import { memoryTimeline, onThisDay } from '../game/memories';
import { giftState } from '../game/gifts';
import { DecisionCenter } from './DecisionCenter';
import { itemTitle } from './Memories';
import { Today } from './Today';
import { EditProfile } from './Settings';
import { PlacesSheet } from './phone/PlacesSheet';
import { RewardsSheet } from './phone/RewardsSheet';
import { VApp, useVSummary } from './v/VApp';
import { backend } from '../backend';
import { vFaceUrl } from '../art/vAvatar';
import { fill, plural, useT } from '../i18n';
import { fmtNum } from '../i18n/format';
import { Bell } from '../components/Bell';
import { ChatButton } from '../components/ChatButton';

type Open = null | 'profile' | 'places' | 'rewards' | 'decide' | 'v';

/** ?decide in the address opens the Decision Center, ?v opens V (a reminder's push links there). Reading has no
 *  side effects, so a second render (React's dev check, a remount) sees the same link; the address forgets it
 *  after the screen mounts, so coming back to the Phone later does not open it again. */
const linkedOpen = (): Open => {
  const q = new URLSearchParams(location.search);
  return q.has('decide') ? 'decide' : q.has('v') && backend.v ? 'v' : null;
};
const forgetLink = () => {
  const q = new URLSearchParams(location.search);
  if (!q.has('decide') && !q.has('v')) return;
  q.delete('decide');
  q.delete('v');
  history.replaceState(history.state, '', `${location.pathname}?${q.toString()}`);
};

export function PhoneScreen() {
  const t = useT();
  const s = useStore();
  const { world, session, me, partner, totals } = s;
  const [open, setOpen] = useState<Open>(linkedOpen);
  useEffect(forgetLink, []);
  const v = useVSummary();
  const uid = session?.userId ?? '';
  const today = dayKey(Date.now());
  const news = useMemo(() => (world ? arcadeNews(world.games, uid, partner?.name ?? t.common.partner) : null), [world, uid, partner]);
  const memories = useMemo(() => (world ? memoryTimeline(world, today) : []), [world, today]);
  // the shared goal with the nearest date, as the Future tile's line and bar
  const goal = useMemo(() => (world ? todayPlan(world, uid, today).future : null), [world, uid, today]);

  if (!world || !me) return null;
  const close = () => setOpen(null);
  const days = daysTogether(world.crew.started_on);
  const level = totals?.level;

  // ── the six apps and their one live line each ──
  const decisions = waitingOnMe((world.decisions ?? []).filter((d) => !d.decided_at), uid, partner?.id ?? null);
  const todos = todoGroups(world, today, 'all', uid);
  const openTodos = todos.late.length + todos.today.length + todos.soon.length + todos.someday.length;
  const otd = onThisDay(memories, today)[0];
  const room = world.room.length;
  const jobs = (view: 'plan') => { localStorage.setItem('vv-jobs-view', view); s.setTab('jobs'); };
  const stats = (view: 'future') => { localStorage.setItem('vv-stats-view', view); s.setTab('progress'); };
  const hub: { kind: HubKind; status: string; badge?: number; progress?: number; open: () => void }[] = [
    { kind: 'safehouse', status: room ? plural(t.phone.hub.room, room) : t.phone.hub.roomEmpty, open: () => s.openSafehouse(true) },
    { kind: 'arcade', status: news?.text ?? t.phone.hub.arcadeIdle, badge: news?.count, open: () => s.openArcade({ view: 'hub' }) },
    { kind: 'memories', status: otd ? fill(t.memories.onThisDayCard, { title: itemTitle(otd, t) }) : memories.length ? plural(t.memories.count, memories.length) : t.phone.hub.memoriesEmpty, open: () => s.openMemories({}) },
    { kind: 'decide', status: decisions ? plural(t.decide.cardWaiting, decisions) : t.phone.hub.decideIdle, badge: decisions, open: () => setOpen('decide') },
    { kind: 'planner', status: openTodos ? plural(t.phone.hub.tasks, openTodos) : t.phone.hub.tasksNone, badge: todos.late.length, open: () => jobs('plan') },
    { kind: 'future', status: goal ? `${goal.pct}% · ${goal.goal.title}` : t.phone.hub.goalsNone, progress: goal ? goal.pct / 100 : undefined, open: () => stats('future') },
  ];

  // ── the two rows under the apps ──
  const myPlaces = world.places.filter((p) => p.user_id === uid);
  const toCashIn = world.purchases.filter((p) => p.buyer === uid && p.status === 'owned').length
    + world.gifts.filter((g) => g.recipient === uid && giftState(g, world) === 'unlocked').length;

  return (
    <div className="screen phone-screen">
      <header className="phone-status">
        <span className="hud phone-status-line">
          <span className="ellipsis">{world.crew.name}</span>
          {days != null && <span className="phone-day">{'\u00a0·\u00a0'}{fill(t.phone.dayN, { n: fmtNum(days) })}</span>}
        </span>
        <ChatButton />
        <Bell />
        <IconButton icon="settings" label={t.settings.title} onClick={() => s.openSettings(true)} className="phone-gear" />
      </header>

      <section className="me-card" aria-label={me.name}>
        <Avatar p={me} size={56} level={level?.level} />
        <div className="me-main">
          <div className="me-top">
            <h1 className="display me-name ellipsis">{me.name}</h1>
            <GameCash n={totals?.cash ?? 0} className="me-cash" />
          </div>
          <div className="me-rank ellipsis"><span className="sunset-text">{rankTitle(level?.level ?? 1)}</span>{me.title && <span className="me-title"> · {me.title}</span>}</div>
          <XpBar progress={level?.progress ?? 0} height={4} />
        </div>
        <IconButton icon="edit" label={t.phone.editProfile} onClick={() => setOpen('profile')} className="me-edit" plain size={18} />
      </section>
      {!partner && (
        <div className="invite me-invite">
          <div className="hud dim">{t.phone.inviteHint}</div>
          <button className="display invite-code" onClick={() => { void navigator.clipboard?.writeText(world.crew.invite_code); s.toast(t.phone.codeCopied); }}>{world.crew.invite_code} <Icon name="copy" size={18} /></button>
        </div>
      )}

      <Today onDecide={() => setOpen('decide')} />

      <nav className="hub-grid" aria-label={t.nav.phone}>
        {hub.map((h) => (
          <button key={h.kind} className="hub-tile" data-hub={h.kind} onClick={h.open}>
            <img className="hub-art" src={hubIcon(h.kind)} alt="" draggable={false} />
            {h.badge ? <span className="hub-badge">{h.badge}</span> : null}
            <span className="hub-title display">{t.phone.hub[h.kind]}</span>
            <span className="hub-status">{h.status}</span>
            {h.progress != null && <XpBar progress={h.progress} height={4} />}
          </button>
        ))}
      </nav>

      <Group className="phone-rows">
        <Row className="phone-places" icon="pin" tint="var(--cyan)" title={t.phone.myPlaces}
          detail={myPlaces.length ? myPlaces.slice(0, 3).map((p) => p.name).join(', ') : t.phone.addPlace}
          value={fmtNum(myPlaces.length)} chevron onClick={() => setOpen('places')} />
        <Row className="phone-rewards" icon="gift" tint="var(--game-cash)" title={t.phone.rewards}
          detail={toCashIn ? plural(t.phone.rewardsWaiting, toCashIn) : t.phone.rewardsHint}
          value={<GameCash n={totals?.cash ?? 0} />} chevron onClick={() => setOpen('rewards')} />
        {v && (
          <Row className="phone-v" lead={<img className="v-ava" src={vFaceUrl(v.look)} alt="" width={30} height={30} />}
            title={v.enabled ? v.look.name : t.v.contact} detail={v.enabled ? t.v.contactLine : t.v.contactOff} chevron onClick={() => setOpen('v')} />
        )}
      </Group>

      {open === 'decide' && <DecisionCenter onClose={close} />}
      {open === 'profile' && <EditProfile onClose={close} />}
      {open === 'places' && <PlacesSheet onClose={close} />}
      {open === 'rewards' && <RewardsSheet onClose={close} />}
      {open === 'v' && <VApp onClose={close} />}
    </div>
  );
}
