import { useMemo } from 'react';
import { useStore, type Tab } from './store';
import { MapScreen } from './screens/MapScreen';
import { JobsScreen } from './screens/JobsScreen';
import { ProgressScreen } from './screens/ProgressScreen';
import { PhoneScreen } from './screens/PhoneScreen';
import { MissionSheet } from './screens/MissionSheet';
import { Composer } from './screens/Composer';
import { Auth, Boot, CrewSetup } from './screens/Onboarding';
import { Overlays } from './overlays/Overlays';
import { Icon } from './components/Icon';
import { approverOf, participantsOf } from './game/missionFlow';
import { playerIds } from './game/stats';
import { backend } from './backend';
import { sfx } from './lib/sound';

export default function App() {
  const s = useStore();
  return (
    <div className="app grain" onPointerDown={() => sfx.unlock()}>
      {s.phase === 'boot' && <Boot />}
      {s.phase === 'signed-out' && <Auth />}
      {s.phase === 'no-crew' && <CrewSetup />}
      {s.phase === 'ready' && <Game />}
      <Toasts />
    </div>
  );
}

function Game() {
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
    { id: 'map', icon: 'map', label: 'Map' },
    { id: 'jobs', icon: 'jobs', label: 'Jobs' },
    { id: 'progress', icon: 'stats', label: 'Stats' },
    { id: 'phone', icon: 'phone', label: 'Phone' },
  ];
  const picking = !!s.pick;

  return (
    <>
      <MapScreen visible={tab === 'map'} />
      {tab === 'jobs' && <JobsScreen />}
      {tab === 'progress' && <ProgressScreen />}
      {tab === 'phone' && <PhoneScreen />}

      {!picking && (
        <nav className="tabbar">
          {tabs.slice(0, 2).map((t) => <TabBtn key={t.id} t={t} badge={t.id === 'jobs' ? badge : 0} />)}
          <button className="tab-plus" aria-label="New mission" onClick={() => s.openComposer()}><Icon name="plus" size={30} /></button>
          {tabs.slice(2).map((t) => <TabBtn key={t.id} t={t} badge={0} />)}
        </nav>
      )}
      {backend.mode === 'demo' && !picking && tab === 'map' && <div className="demo-tag hud" onClick={() => backend.switchPlayer?.()}>Demo · playing as {s.me?.name} ⇄</div>}

      {s.composer.open && <Composer key={JSON.stringify(s.composer.preset ?? {}).length} />}
      {s.openMissionId && !picking && <MissionSheet />}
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
      {toasts.map((t) => <div key={t.id} className={`toast panel ${t.tone ?? ''}`}>{t.text}</div>)}
    </div>
  );
}
