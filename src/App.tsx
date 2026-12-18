import { lazy, Suspense, useEffect, useMemo, useState } from 'react';
import { useStore, type Tab } from './store';
import { JobsScreen } from './screens/JobsScreen';
import { ProgressScreen } from './screens/ProgressScreen';
import { PhoneScreen } from './screens/PhoneScreen';
import { BankScreen } from './screens/BankScreen';
import { MissionSheet } from './screens/MissionSheet';
import { Composer } from './screens/Composer';
import { Safehouse } from './screens/Safehouse';
import { Memories } from './screens/Memories';
import { PlaceSheet } from './components/PlaceSheet';
import { Auth, Boot, CrewSetup, NewPassword, OfflineBoot } from './screens/Onboarding';
import { isRecovery } from './lib/invite';
import { backend } from './backend';
import { Overlays } from './overlays/Overlays';
import { LocationAsk } from './screens/PrivacySheet';
import { Intro, shouldPlayIntro } from './screens/Intro';
import { Icon } from './components/Icon';
import { ConfirmHost } from './components/Confirm';
import { approverOf, participantsOf } from './game/missionFlow';
import { playerIds } from './game/stats';
import { sfx } from './lib/sound';
import { useT } from './i18n';
import { ActivitySheet } from './screens/ActivitySheet';
import { Chat } from './screens/Chat';
import { Settings } from './screens/Settings';
import { Mood } from './components/Mood';

// the map library is most of the app's weight: sign-in and the intro do not wait for it
const MapScreen = lazy(() => import('./screens/MapScreen').then((m) => ({ default: m.MapScreen })));
// the games load when you first open the arcade
const Arcade = lazy(() => import('./arcade/Arcade'));

export default function App() {
  const t = useT();
  const s = useStore();
  // On a cold launch, play the intro over everything while the app loads underneath.
  const [intro, setIntro] = useState(shouldPlayIntro);
  const booting = s.phase === 'boot';
  // opened from the password email: once the link has signed me in, ask for the new password
  const [recovery, setRecovery] = useState(() => isRecovery(location.search, location.hash));
  const endRecovery = () => {
    setRecovery(false);
    const q = new URLSearchParams(location.search); q.delete('reset');
    history.replaceState(history.state, '', `${location.pathname}${q.size ? `?${q}` : ''}`);
  };
  // once a day: "opened today", for the owner's count of active couples (a day and a couple, nothing else)
  useEffect(() => {
    if (s.phase !== 'ready') return;
    const today = new Date().toISOString().slice(0, 10);
    try { if (localStorage.getItem('vv-seen') === today) return; localStorage.setItem('vv-seen', today); } catch { /* private mode */ }
    void backend.markSeen().catch(() => {});
  }, [s.phase]);
  return (
    <div className="app" onPointerDown={() => sfx.unlock()}>
      {intro && <Intro mode={intro} onDone={() => setIntro(null)} />}
      {booting && <Boot />}
      {!booting && s.phase === 'signed-out' && <Auth />}
      {!booting && s.phase === 'no-crew' && <CrewSetup />}
      {!booting && s.phase === 'ready' && <Game deferMap={!!intro} />}
      {recovery && (s.phase === 'ready' || s.phase === 'no-crew') && <NewPassword onDone={endRecovery} />}
      {s.phase === 'offline' && <OfflineBoot onRetry={() => void s.refresh()} />}
      {s.phase === 'ready' && s.offline && <div className="offline-bar hud" role="status">{t.nav.offline}</div>}
      <ConfirmHost />
      <Toasts />
    </div>
  );
}

function Game({ deferMap }: { deferMap: boolean }) {
  const t = useT();
  const s = useStore();
  const { tab, world, session } = s;
  const badge = useMemo(() => {
    if (!world || !session) return 0;
    const ids = playerIds(world);
    return world.missions.filter((m) =>
      (m.status === 'offered' && m.created_by !== session.userId && participantsOf(m, ids).includes(session.userId)) ||
      (m.status === 'review' && approverOf(m, ids) === session.userId)).length;
  }, [world, session]);

  const tabs: { id: Tab; icon: string; label: string }[] = [
    { id: 'map', icon: 'map', label: t.nav.map },
    { id: 'jobs', icon: 'jobs', label: t.nav.jobs },
    { id: 'bank', icon: 'bank', label: t.nav.bank },
    { id: 'progress', icon: 'stats', label: t.nav.stats },
    { id: 'phone', icon: 'phone', label: t.nav.phone },
  ];
  const picking = !!s.pick;

  return (
    <>
      {/* the map is the heaviest start-up work: it waits until the intro is over so the intro stays smooth */}
      {deferMap ? <div className="map-loading" /> : <Suspense fallback={<div className="map-loading" />}><MapScreen visible={tab === 'map'} /></Suspense>}
      {tab === 'jobs' && <JobsScreen key={s.navKey} />}
      {tab === 'bank' && <BankScreen key={s.navKey} />}
      {tab === 'progress' && <ProgressScreen key={s.navKey} />}
      {tab === 'phone' && <PhoneScreen key={s.navKey} />}

      {!picking && (
        <nav className="tabbar">
          {tabs.slice(0, 3).map((t) => <TabBtn key={t.id} t={t} badge={t.id === 'jobs' ? badge : 0} />)}
          <button className="tab-plus" aria-label={t.nav.newMission} onClick={() => s.openComposer()}><Icon name="plus" size={30} /></button>
          {tabs.slice(3).map((t) => <TabBtn key={t.id} t={t} badge={0} />)}
        </nav>
      )}

      {s.safehouse && <Safehouse />}
      {s.memories && <Memories />}
      {s.arcade && <Suspense fallback={<div className="arcade-loading" />}><Arcade /></Suspense>}
      {s.composer.open && <Composer key={JSON.stringify(s.composer.preset ?? {}).length} />}
      {s.openMissionId && !picking && <MissionSheet />}
      {s.placeDraft && !picking && <PlaceSheet />}
      {s.settingsOpen && !picking && <Settings />}
      {s.chatOpen && !picking && <Chat />}
      {s.activityOpen && !picking && <ActivitySheet />}
      {s.mood && <Mood />}
      {!picking && !deferMap && s.overlays.length === 0 && !s.composer.open && !s.activityOpen && !s.chatOpen && !s.settingsOpen && <LocationAsk />}
      <Overlays />
    </>
  );
}

function TabBtn({ t, badge }: { t: { id: Tab; icon: string; label: string }; badge: number }) {
  const s = useStore();
  return (
    <button className={`tab ${s.tab === t.id ? 'on' : ''}`} onClick={() => s.setTab(t.id)}>
      <span className="tab-ico"><Icon name={t.icon} size={22} />{badge > 0 && <span className="badge">{badge}</span>}</span>
      <span className="hud">{t.label}</span>
    </button>
  );
}

function Toasts() {
  const { toasts } = useStore();
  return (
    <div className="toasts">
      {toasts.map((t) => (
        <div key={t.id} className={`toast panel ${t.tone ?? ''} ${t.action ? 'has-action' : ''}`} role="status">
          <span>{t.text}</span>
          {t.action && <button className="toast-action hud" onClick={t.action.run}>{t.action.label}</button>}
        </div>
      ))}
    </div>
  );
}
