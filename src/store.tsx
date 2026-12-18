import {
  createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode,
} from 'react';
import { focusCalendar } from './lib/calendarFocus';
import { friendlyError, isNetworkError } from './lib/errors';
import { backend, type NewMission, type Session } from './backend';
import type { ChatEvent } from './backend/types';
import type { Gift, Mission, PlaceKind, Profile, World } from './game/types';
import { newlyUnlockedGifts } from './game/gifts';
import { unreadCount } from './game/activity';
import { achievementsFor } from './game/achievements';
import {
  allowedActions, applyAction, approverOf, dueForReveal, isCoop, isLocked, participantsOf, recipientsOf, sweepExpired,
  type ActionExtra, type MissionAction,
} from './game/missionFlow';
import { partnerOf, playerIds, playerTotals, type PlayerTotals } from './game/stats';
import { distanceM, type LatLng } from './lib/geo';
import { deviceTimeZone, levelOf, roundApprox } from './game/privacy';
import { sfx } from './lib/sound';
import { monthKey, prevMonth } from './game/money';
import { markBusy } from './lib/updateGate';
import { fill, inLang, lang, pushText, setLang, takePendingLang, tr, useLang, type Dict } from './i18n';
import { fmtMoney } from './i18n/format';

/** Does this world hold a row with this id? (Realtime deletes arrive for every couple, with only an id.) */
function holds(w: World | null, id: string): boolean {
  if (!w || !id) return false;
  return [w.missions, w.shop, w.purchases, w.dailies, w.money, w.places, w.gifts, w.savings, w.profiles, w.events, w.room, w.games,
    w.categories, w.budgets, w.recurring, w.goals, w.goalMoves, w.tasks, w.lists, w.futures, w.decisions, w.decisionOptions, w.decisionAnswers, w.memories]
    .some((rows) => (rows as { id: string }[] | undefined)?.some((x) => x.id === id));
}


/** The face that answers a date invitation: for the one who answered, and for the one who asked. */
export interface Mood { kind: 'happy' | 'sad'; title: string; /** set for the one who asked: who answered */ who?: string; note?: string }
const MOOD_SEEN = 'vv-mood-seen';
export type Tab = 'map' | 'jobs' | 'bank' | 'progress' | 'phone';
export type Phase = 'boot' | 'signed-out' | 'no-crew' | 'ready' | 'offline';

export type Overlay =
  | { kind: 'incoming'; mission: Mission }
  | { kind: 'passed'; mission: Mission }
  | { kind: 'failed'; mission: Mission }
  | { kind: 'levelup'; level: number }
  | { kind: 'month'; month: string }
  | { kind: 'gift'; gift: Gift; achievement: string };

export type ArcadeRoute = { view: 'hub' } | { view: 'match'; id: string } | { view: 'practice'; game: 'skyline' }
  /** Straight into a game from the safehouse: its live match, or a challenge to the partner. */
  | { view: 'start'; game: 'sea' | 'pool' | 'skyline' }
  /** A game against V, on this phone. */
  | { view: 'vs-v'; game: 'sea' | 'pool' | 'skyline' };

function arcadeFromUrl(): ArcadeRoute | null {
  const q = new URLSearchParams(location.search);
  const id = q.get('game');
  if (id) return { view: 'match', id };
  if (q.get('play') === 'skyline') return { view: 'practice', game: 'skyline' };
  return q.has('arcade') ? { view: 'hub' } : null;
}

export interface Toast { id: number; text: string; tone?: 'good' | 'bad' | 'info'; action?: ToastAction }
/** A button on a toast, e.g. «Open chat» after sharing. */
export interface ToastAction { label: string; run: () => void }

/** A place being added or edited in the place sheet. */
export interface PlaceDraft { id?: string; name: string; kind: PlaceKind; lat: number; lng: number; address: string }

export interface PickRequest {
  initial: LatLng | null;
  resolve: (p: { lat: number; lng: number; name: string } | null) => void;
}

export interface MemoriesRoute { id?: string; place?: string }

interface Store {
  phase: Phase;
  /** The last refresh could not reach the server: what is on screen may be out of date. */
  offline: boolean;
  session: Session | null;
  me: Profile | null;
  partner: Profile | null;
  world: World | null;
  totals: PlayerTotals | null;
  position: LatLng | null;
  tab: Tab;
  setTab: (t: Tab) => void;
  openMissionId: string | null;
  openMission: (id: string | null) => void;
  /** fromTask: a planner to-do this mission is made from; it then points at the mission. */
  composer: { open: boolean; preset?: Partial<NewMission>; fromTask?: string };
  openComposer: (preset?: Partial<NewMission>, fromTask?: string) => void;
  closeComposer: () => void;
  /** The couple's safehouse, full screen. */
  safehouse: boolean;
  openSafehouse: (open: boolean) => void;
  /** Memories: the timeline sheet, opened at one memory (`id`, a timeline key) or one place (`place`). */
  memories: MemoriesRoute | null;
  openMemories: (r: MemoriesRoute | null) => void;
  /** The map, in Memory lane, at this spot (from a memory). `at` makes the same spot fly again. */
  /** Where the map flies next; with placeId it opens that place's card (memory lane stays off). */
  mapFocus: { lat: number; lng: number; at: number; placeId?: string } | null;
  showOnMap: (lat: number, lng: number) => void;
  /** The arcade: the games menu, one game, or solo practice. Opens over everything (the safehouse too). */
  arcade: ArcadeRoute | null;
  openArcade: (r: ArcadeRoute | null) => void;
  pick: PickRequest | null;
  pickLocation: (initial: LatLng | null) => Promise<{ lat: number; lng: number; name: string } | null>;
  placeDraft: PlaceDraft | null;
  /** Pick a spot on the map, then name it in the place sheet. */
  startAddPlace: () => Promise<void>;
  editPlace: (d: PlaceDraft | null) => void;
  /** Notifications: the feed sheet, how many are unread, and going to what a line is about. */
  activityOpen: boolean;
  openActivity: (open: boolean) => void;
  unread: number;
  /** The chat, on the whole screen (`?chat`), and the partner's messages I have not read (its badge). */
  chatOpen: boolean;
  openChat: (open: boolean) => void;
  /** Settings, pushed over the tabs from the Phone's gear (or ?settings / ?privacy in the address) */
  settingsOpen: boolean;
  openSettings: (open: boolean) => void;
  chatUnread: number;
  setChatUnread: (n: number) => void;
  /** Live chat events while the app runs (one connection for the whole app). Returns the way to stop listening. */
  onChat: (fn: (e: ChatEvent) => void) => () => void;
  /** Tell the partner I am typing. */
  chatTyping: () => void;
  /** Changes when go() lands on a screen, so the screen opens on the right view. */
  navKey: number;
  go: (url: string) => void;
  /** The smiley after a date answer */
  mood: Mood | null;
  showMood: (m: Mood | null) => void;
  overlays: Overlay[];
  dismissOverlay: () => void;
  showMonthRecap: (month: string) => void;
  toasts: Toast[];
  toast: (text: string, tone?: Toast['tone'], action?: ToastAction) => void;
  /** Push to a partner, written in THEIR language: `build` gets their dictionary (formats follow it too). */
  notify: (to: string | null | undefined, build: (t: Dict) => [string, string], url?: string, tag?: string) => void;
  refresh: () => Promise<void>;
  act: (m: Mission, action: MissionAction, extra?: ActionExtra) => Promise<void>;
  /** Resolves true once the server has the mission. */
  createMission: (m: NewMission, fromTask?: string) => Promise<boolean>;
  toggleObjective: (m: Mission, objectiveId: string) => Promise<void>;
  startLocation: () => void;
  run: <T>(fn: () => Promise<T>, okText?: string) => Promise<T | undefined>;
}

const Ctx = createContext<Store | null>(null);
export const useStore = () => {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider missing');
  return s;
};

const seenKey = (uid: string) => `vv-seen-${uid}`;
const levelKey = (uid: string) => `vv-level-${uid}`;
const recapKey = (uid: string) => `vv-recap-${uid}`;

export function StoreProvider({ children }: { children: ReactNode }) {
  // a new language re-renders every screen, including texts read with tr() outside a useT() component
  useLang();
  const [phase, setPhase] = useState<Phase>('boot');
  const [offline, setOffline] = useState(() => typeof navigator !== 'undefined' && navigator.onLine === false);
  const [session, setSession] = useState<Session | null>(null);
  const [world, setWorld] = useState<World | null>(null);
  const [myProfile, setMyProfile] = useState<Profile | null>(null);
  const [tab, setTab] = useState<Tab>(() => {
    const t = new URLSearchParams(location.search).get('tab');
    if (/[?&](calendar|plan)\b/.test(location.search)) return 'jobs';
    return t === 'jobs' || t === 'bank' || t === 'progress' || t === 'phone' ? t : 'map';
  });
  const [openMissionId, openMission] = useState<string | null>(
    () => new URLSearchParams(location.search).get('mission'),
  );
  const [composer, setComposer] = useState<Store['composer']>({ open: false });
  const [safehouse, setSafehouse] = useState(() => /[?&]safehouse\b/.test(location.search));
  const [activityOpen, setActivityOpen] = useState(() => /[?&]activity\b/.test(location.search));
  const [chatOpen, setChatOpen] = useState(() => /[?&]chat\b/.test(location.search));
  const [settingsOpen, setSettingsOpen] = useState(() => /[?&](settings|privacy)\b/.test(location.search));
  const [chatUnread, setChatUnread] = useState(0);
  const chatOpenRef = useRef(chatOpen);
  chatOpenRef.current = chatOpen;
  const chatHandlers = useRef(new Set<(e: ChatEvent) => void>());
  const chatLink = useRef<{ typing(): void; off(): void } | null>(null);
  const [navKey, setNavKey] = useState(0);
  const [mood, showMood] = useState<Mood | null>(null);
  const [memories, setMemories] = useState<MemoriesRoute | null>(() => (/[?&]memories\b/.test(location.search) ? {} : null));
  const [mapFocus, setMapFocus] = useState<Store['mapFocus']>(null);
  const [arcade, setArcade] = useState<ArcadeRoute | null>(arcadeFromUrl);
  const [pick, setPick] = useState<PickRequest | null>(null);
  const [placeDraft, setPlaceDraft] = useState<PlaceDraft | null>(null);
  const [overlays, setOverlays] = useState<Overlay[]>([]);
  const [toasts, setToasts] = useState<Toast[]>([]);
  const [position, setPosition] = useState<LatLng | null>(null);
  const lastSentPos = useRef<{ p: LatLng; t: number } | null>(null);
  const watchId = useRef<number | null>(null);
  const unlocked = useRef(new Set<string>()); // gifts this phone already celebrated
  const unlocking = useRef(new Set<string>());
  const worldRef = useRef<World | null>(null);
  worldRef.current = world;
  const loading = useRef<Promise<void> | null>(null);
  const reloadAgain = useRef(false);
  const savingNow = useRef(0);
  const locationSentAt = useRef(0);

  const toast = useCallback((text: string, tone: Toast['tone'] = 'info', action?: ToastAction) => {
    const id = Date.now() + Math.random();
    // One message at a time: a newer one replaces the last, and each stays just long enough to read
    // (a little longer when it offers a button).
    setToasts([{ id, text, tone, action }]);
    setTimeout(() => setToasts((t) => t.filter((x) => x.id !== id)), Math.min(4200, 2200 + text.length * 25) + (action ? 1800 : 0));
  }, []);

  /** Compare the fresh world with what this player has already seen and queue overlays. */
  const detectEvents = useCallback((w: World, uid: string) => {
    const ids = playerIds(w);
    const raw = localStorage.getItem(seenKey(uid));
    const seen = new Set<string>(raw ? JSON.parse(raw) : []);
    const first = raw === null;
    const queue: Overlay[] = [];
    const name = (id: string | null) => w.profiles.find((p) => p.id === id)?.name ?? tr().common.partner;
    const t = tr().store;
    for (const m of w.missions) {
      const k = `${m.id}:${m.status}`;
      if (seen.has(k)) continue;
      seen.add(k);
      if (first) continue;
      const mine = participantsOf(m, ids).includes(uid);
      if (m.status === 'offered' && mine && m.created_by !== uid) queue.push({ kind: 'incoming', mission: m });
      else if (m.status === 'completed' && recipientsOf(m, ids).includes(uid)) queue.push({ kind: 'passed', mission: m });
      else if (m.status === 'failed' && mine) queue.push({ kind: 'failed', mission: m });
      else if (m.status === 'review' && approverOf(m, ids) === uid) toast(fill(t.proofIn, { name: name(m.submitted_by), title: m.title }), 'info');
      else if (m.status === 'active' && m.created_by === uid && !isCoop(m) && m.accepted_at) toast(fill(t.accepted, { name: name(m.assignee), title: m.title }), 'good');
      else if (m.status === 'declined' && m.created_by === uid) toast(fill(t.declined, { name: name(m.assignee), title: m.title }), 'bad');
      else if (m.status === 'completed' && m.created_by === uid) toast(fill(t.complete, { title: m.title }), 'good');
    }

    // Gifts: the server opens a gift once it agrees the achievement is reached (it then stays open,
    // even if a streak breaks later). Celebrate only what the server confirmed.
    for (const g of newlyUnlockedGifts(w, uid)) {
      if (unlocking.current.has('gift:' + g.id) || unlocked.current.has(g.id)) continue;
      unlocking.current.add('gift:' + g.id);
      const titleOf = () => achievementsFor(w, uid).find((a) => a.id === g.achievement_id)?.title ?? tr().store.achievement;
      const title = titleOf();
      void backend.unlockGift(g.id).then((text) => {
        unlocked.current.add(g.id);
        const to = w.profiles.find((p) => p.id === g.giver);
        void inLang(to?.locale, (d) => pushText(d.push.giftUnlocked, { name: name(uid), title: titleOf(), text })).then(([a, b]) => backend.notify(g.giver, a, b));
        if (first) return;
        sfx.levelUp();
        setOverlays((o) => [...o, { kind: 'gift', gift: { ...g, text, unlocked_at: new Date().toISOString() }, achievement: title }]);
      }).catch(() => { /* not yet by the server's count; try again on the next refresh */ })
        .finally(() => unlocking.current.delete('gift:' + g.id));
    }
    localStorage.setItem(seenKey(uid), JSON.stringify([...seen].slice(-2000)));

    const lvl = playerTotals(w, uid).level.level;
    const prev = Number(localStorage.getItem(levelKey(uid)) ?? 0);
    if (prev && lvl > prev) queue.push({ kind: 'levelup', level: lvl });
    localStorage.setItem(levelKey(uid), String(lvl));

    // First open in a new month: show last month's money recap once.
    const lastMonth = prevMonth(monthKey(new Date()));
    if (localStorage.getItem(recapKey(uid)) !== lastMonth && (w.money.some((e) => monthKey(e.day) === lastMonth) || w.savings.some((x) => monthKey(x.day) === lastMonth))) {
      queue.push({ kind: 'month', month: lastMonth });
    }
    localStorage.setItem(recapKey(uid), lastMonth);

    if (queue.length) {
      const first = queue[0];
      if (first.kind === 'incoming') sfx.incoming();
      setOverlays((o) => [...o, ...queue]);
    }
  }, [toast]);

  const refresh = useCallback(async () => {
    if (loading.current) {
      reloadAgain.current = true;
      return loading.current;
    }
    const job = (async () => {
      // The phone knows it has no connection: say so now rather than after the client's retries.
      // (The demo keeps everything on the phone, so it carries on.)
      if (backend.mode !== 'demo' && typeof navigator !== 'undefined' && navigator.onLine === false) {
        setOffline(true);
        setPhase((p) => (p === 'boot' || p === 'signed-out' ? 'offline' : p));
        return;
      }
      try {
        const s = await backend.getSession();
        setSession(s);
        if (!s) { setPhase('signed-out'); setWorld(null); return; }
        let w = await backend.load();
        if (!w) {
          setMyProfile(await backend.myProfile());
          setPhase('no-crew');
          setWorld(null);
          return;
        }
        const expired = sweepExpired(w.missions, Date.now());
        // both phones may sweep the same mission: the second one is refused, which is fine
        if (expired.length) await Promise.allSettled(expired.map((e) => backend.patchMission(e.id, e.patch)));
        // secrets whose reveal time has come: the server opens them
        const due = w.missions.filter((m) => dueForReveal(m, s.userId, playerIds(w as World), Date.now()));
        if (due.length) await Promise.allSettled(due.map((m) => backend.revealMission(m.id)));
        if (expired.length || due.length) w = (await backend.load()) ?? w;
        setWorld(w);
        setMyProfile(w.profiles.find((p) => p.id === s.userId) ?? null);
        setPhase('ready');
        setOffline(false);
        detectEvents(w, s.userId);
      } catch (e) {
        console.error(e);
        if (isNetworkError(e)) {
          // keep whatever is on screen; a signed-in player is never sent back to the sign-in form for a bad signal
          setOffline(true);
          setPhase((p) => (p === 'boot' ? 'offline' : p));
        } else {
          toast(friendlyError(e), 'bad');
          setPhase((p) => (p === 'boot' || p === 'offline' ? 'signed-out' : p));
        }
      }
    })();
    loading.current = job;
    await job;
    loading.current = null;
    if (reloadAgain.current) {
      reloadAgain.current = false;
      await refresh();
    }
  }, [detectEvents, toast]);

  // boot + auth changes
  useEffect(() => {
    void refresh();
    let who: string | null | undefined;
    return backend.onAuthChange((sess) => {
      const id = sess?.userId ?? null;
      if (who !== undefined && id !== who) setOverlays([]);
      who = id;
      void refresh();
    });
  }, [refresh]);

  // the network comes and goes: catch up the moment it is back, and keep trying while the first load is stuck
  useEffect(() => {
    const on = () => void refresh();
    const off = () => setOffline(true);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    const retry = phase === 'offline' ? setInterval(on, 5000) : undefined;
    return () => { window.removeEventListener('online', on); window.removeEventListener('offline', off); clearInterval(retry); };
  }, [refresh, phase]);

  // realtime + resume
  const crewId = world?.crew.id;
  useEffect(() => {
    if (!crewId) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const debounced = () => { clearTimeout(t); t = setTimeout(() => void refresh(), 250); };
    const off = backend.subscribe(crewId, (deletedId, row) => {
      if (deletedId !== undefined && !holds(worldRef.current, deletedId)) return; // another couple's row
      // While a save is in flight, the refresh that follows it will show this change too.
      if (savingNow.current > 0) return;
      // The echo of my own location update: nothing else changed. (Anything a partner does that touches
      // my profile also changes a mission, purchase or gift row, which still triggers a refresh.)
      if (row?.table === 'profiles' && row.id === session?.userId && Date.now() - locationSentAt.current < 3000) return;
      debounced();
    });
    const onVis = () => { if (document.visibilityState === 'visible') debounced(); };
    document.addEventListener('visibilitychange', onVis);
    const tick = setInterval(debounced, 60_000);
    return () => { off(); document.removeEventListener('visibilitychange', onVis); clearInterval(tick); clearTimeout(t); };
  }, [crewId, refresh]);

  // the chat: one live connection for the app; while the chat is closed, its changes move the badge
  useEffect(() => {
    if (!crewId) return;
    let t: ReturnType<typeof setTimeout> | undefined;
    const count = () => { clearTimeout(t); t = setTimeout(() => { backend.chatUnread().then(setChatUnread).catch(() => {}); }, 300); };
    const link = backend.subscribeChat(crewId, (e) => {
      chatHandlers.current.forEach((h) => h(e));
      if (e.type === 'change' && !chatOpenRef.current) count();
    });
    chatLink.current = link;
    count();
    const onVis = () => { if (document.visibilityState === 'visible' && !chatOpenRef.current) count(); };
    document.addEventListener('visibilitychange', onVis);
    return () => { link.off(); chatLink.current = null; document.removeEventListener('visibilitychange', onVis); clearTimeout(t); };
  }, [crewId]);
  // closing the chat: the count is what is still unread (usually nothing)
  useEffect(() => {
    if (!chatOpen && crewId) backend.chatUnread().then(setChatUnread).catch(() => {});
  }, [chatOpen, crewId]);

  const me = myProfile;

  // Language follows the profile, so all of a person's devices switch together. A choice made on the sign-in
  // screen (before there was a profile) is written to the profile once, then the profile leads again.
  useEffect(() => {
    if (!me) return;
    if (takePendingLang()) { if ((me.locale ?? 'en') !== lang()) void backend.updateProfile({ locale: lang() }).catch(() => {}); return; }
    if ((me.locale ?? 'en') !== lang()) void setLang(me.locale ?? 'en');
  }, [me?.id, me?.locale]); // eslint-disable-line react-hooks/exhaustive-deps
  // Reminders follow this phone's clock: keep the profile's time zone in step (travel included).
  // Skipped while the database has no such column yet (the field is then missing from the profile).
  useEffect(() => {
    if (!me || !('time_zone' in me)) return;
    const z = deviceTimeZone();
    if (z && z !== me.time_zone) void backend.updateProfile({ time_zone: z }).catch(() => {});
  }, [me?.id, me?.time_zone]); // eslint-disable-line react-hooks/exhaustive-deps
  const partner = world && session ? partnerOf(world, session.userId) : null;

  // My date invitation got its answer: the happy or sad face, once per invitation (also when it came while away),
  // and only on a screen someone is looking at.
  const [visible, setVisible] = useState(() => !document.hidden);
  useEffect(() => {
    const f = () => setVisible(!document.hidden);
    document.addEventListener('visibilitychange', f);
    return () => document.removeEventListener('visibilitychange', f);
  }, []);
  useEffect(() => {
    if (!world || !session || !visible) return;
    const seen = new Set<string>(JSON.parse(localStorage.getItem(MOOD_SEEN) ?? '[]'));
    const week = Date.now() - 7 * 864e5;
    const fresh = world.events.find((e) => e.created_by === session.userId && (e.invite === 'yes' || e.invite === 'no')
      && !seen.has(e.id) && e.answered_at && Date.parse(e.answered_at) > week);
    if (!fresh) return;
    seen.add(fresh.id);
    localStorage.setItem(MOOD_SEEN, JSON.stringify([...seen].slice(-100)));
    const who = world.profiles.find((p) => p.id === fresh.invitee)?.name ?? tr().common.partner;
    showMood({ kind: fresh.invite === 'yes' ? 'happy' : 'sad', title: fresh.title, who, note: fresh.invite_note ?? '' });
  }, [world?.events, session?.userId, visible]); // eslint-disable-line react-hooks/exhaustive-deps
  const totals = useMemo(() => (world && session ? playerTotals(world, session.userId) : null), [world, session]);

  const run = useCallback(async <T,>(fn: () => Promise<T>, okText?: string) => {
    const done = markBusy();
    savingNow.current++;
    try {
      const r = await fn();
      if (okText) toast(okText, 'good');
      await refresh();
      return r;
    } catch (e) {
      toast(friendlyError(e), 'bad');
      if (isNetworkError(e)) setOffline(true);
      else void refresh(); // undo anything shown optimistically
      return undefined;
    } finally {
      done();
      savingNow.current--;
    }
  }, [refresh, toast]);

  const notify = useCallback((to: string | null | undefined, build: (t: Dict) => [string, string], url?: string, tag?: string) => {
    if (!to) return;
    const locale = world?.profiles.find((p) => p.id === to)?.locale;
    void inLang(locale, build).then(([title, body]) => backend.notify(to, title, body, url, tag)).catch(() => {});
  }, [world]);

  const notifyIds = useCallback((ids: (string | null | undefined)[], build: (t: Dict) => [string, string], missionId?: string) => {
    const uid = session?.userId;
    const url = missionId ? `/?mission=${missionId}` : '/';
    [...new Set(ids)].filter((x): x is string => !!x && x !== uid).forEach((to) => notify(to, build, url));
  }, [session, notify]);

  const act = useCallback(async (m: Mission, action: MissionAction, extra: ActionExtra = {}) => {
    if (!session || !world) return;
    const uid = session.userId;
    const ids = playerIds(world);
    if (!allowedActions(m, uid, ids, Date.now()).includes(action)) {
      toast(tr().store.notAvailable, 'bad');
      return;
    }
    const patch = applyAction(m, action, uid, Date.now(), extra);
    const ok = await run(async () => {
      await backend.patchMission(m.id, patch);
      const after = { ...m, ...patch } as Mission;
      const myName = me?.name ?? tr().common.partner;
      const v = { name: myName, title: m.title };
      switch (action) {
        case 'accept': notifyIds([m.created_by], (d) => pushText(d.push.missionAccepted, v), m.id); break;
        case 'decline': notifyIds([m.created_by], (d) => pushText(d.push.missionDeclined, v), m.id); break;
        case 'cancel': notifyIds(participantsOf(m, ids), (d) => pushText(d.push.missionCancelled, v), m.id); break;
        case 'complete':
          if (after.status === 'review') notifyIds([approverOf(after, ids)], (d) => pushText(d.push.proofSubmitted, v), m.id);
          else notifyIds([m.created_by, ...recipientsOf(m, ids)], (d) => pushText(d.push.missionCompleted, v), m.id);
          break;
        case 'approve': notifyIds(recipientsOf(m, ids), (d) => pushText(d.push.missionApproved, { ...v, xp: m.xp_reward, cash: fmtMoney(m.cash_reward) }), m.id); break;
        case 'reject': notifyIds([m.submitted_by], (d) => pushText(extra.note ? d.push.proofRejectedNote : d.push.proofRejected, { ...v, note: extra.note ?? '' }), m.id); break;
      }
      return true;
    });
    if (!ok) return;
    if (action === 'accept') { sfx.open(); toast(tr().store.started, 'good'); }
    if (action === 'decline') sfx.failed();
  }, [session, world, me, run, notifyIds, toast]);

  const createMission = useCallback(async (m: NewMission, fromTask?: string) => {
    const created = await run(() => backend.insertMission(m));
    if (!created || !world) return !!created;
    // the to-do stays one row and follows the mission from now on
    if (fromTask) await run(() => backend.updateTask(fromTask, { mission_id: created.id }).then(() => true));
    sfx.cash();
    toast(tr().store.sent, 'good');
    const to = created.assignee ? [created.assignee] : playerIds(world);
    const v = { name: me?.name ?? tr().common.partner, title: created.title };
    // a mission for one of you is in their feed with a push from the server; a secret or a co-op one is told from here
    if (created.is_secret || !created.assignee) notifyIds(to, (d) => pushText(created.is_secret ? d.push.missionSecret : d.push.missionNew, v), created.id);
    return true;
  }, [run, world, me, toast, notifyIds]);

  const toggleObjective = useCallback(async (m: Mission, oid: string) => {
    const objectives = m.objectives.map((o) => (o.id === oid ? { ...o, done: !o.done } : o));
    sfx.tap();
    setWorld((w) => w && { ...w, missions: w.missions.map((x) => (x.id === m.id ? { ...x, objectives } : x)) });
    const done = !!objectives.find((o) => o.id === oid)?.done;
    await run(() => backend.tickObjective(m.id, oid, done));
  }, [run]);

  // location: watch while the app is open; share with partner if enabled; unlock secrets on arrival
  const startLocation = useCallback(() => {
    if (watchId.current != null || !('geolocation' in navigator)) return;
    watchId.current = navigator.geolocation.watchPosition(
      (pos) => setPosition({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => {},
      { enableHighAccuracy: true, maximumAge: 15_000, timeout: 20_000 },
    );
  }, []);

  useEffect(() => {
    if (!position || !me || !world || !session) return;
    const level = levelOf(me);
    if (level !== 'city') {
      // approx: the phone rounds before anything leaves it (the server rounds again)
      const share = level === 'approx' ? roundApprox(position) : position;
      const last = lastSentPos.current;
      if (!last || Date.now() - last.t > 60_000 || distanceM(last.p, share) > 75) {
        lastSentPos.current = { p: share, t: Date.now() };
        locationSentAt.current = Date.now();
        void backend.updateProfile({ lat: share.lat, lng: share.lng, location_at: new Date().toISOString() });
      }
    }
    for (const m of world.missions) {
      if (m.status !== 'active' || m.lat == null || m.lng == null) continue;
      if (!isLocked(m, session.userId, Date.now()) || unlocking.current.has(m.id)) continue;
      if (distanceM(position, { lat: m.lat, lng: m.lng }) <= m.radius_m) {
        unlocking.current.add(m.id);
        void run(async () => { await backend.revealMission(m.id, position); return true; }).then((ok) => {
          // a failed try (weak signal at the spot) is retried after 30 s, not on every GPS fix
          if (!ok) { setTimeout(() => unlocking.current.delete(m.id), 30_000); return; }
          sfx.levelUp();
          toast(tr().store.secretUnlocked, 'good');
          openMission(m.id);
        });
      }
    }
  }, [position, me, world, session, run, toast]);

  const pickLocation = useCallback((initial: LatLng | null) =>
    new Promise<{ lat: number; lng: number; name: string } | null>((resolve) => {
      setTab('map');
      setPick({ initial, resolve: (p) => { setPick(null); resolve(p); } });
    }), []);

  const startAddPlace = useCallback(async () => {
    const back = tab;
    const p = await pickLocation(position);
    setTab(back);
    if (p) setPlaceDraft({ name: p.name, kind: 'other', lat: p.lat, lng: p.lng, address: p.name });
  }, [pickLocation, position, tab]);

  const go = useCallback((url: string) => {
    const q = new URLSearchParams(url.split('?')[1] ?? '');
    setActivityOpen(false);
    if (q.has('chat')) { setChatOpen(true); return; }
    if (q.has('settings') || q.has('privacy')) { setSettingsOpen(true); if (!q.has('privacy')) return; }
    if (q.get('mission')) { openMission(q.get('mission')); return; }
    if (q.get('game')) { setArcade({ view: 'match', id: q.get('game') as string }); return; }
    if (q.has('safehouse')) { setSafehouse(true); return; }
    if (q.has('memories')) { setMemories(q.get('memory') ? { id: 'memory:' + q.get('memory') } : {}); return; }
    // a place: the map, flown to it, with its card open
    const placeId = q.get('place');
    const place = placeId ? worldRef.current?.places.find((p) => p.id === placeId) : null;
    if (place) { setMemories(null); setSafehouse(false); setTab('map'); setMapFocus({ lat: place.lat, lng: place.lng, at: Date.now(), placeId: place.id }); return; }
    // a day in the calendar
    const day = q.get('day');
    if (day && /^\d{4}-\d\d-\d\d$/.test(day)) focusCalendar(day);
    // the screens read their view (calendar, plan, future, decide) from the address when they open
    history.replaceState(history.state, '', `${location.pathname}?${q.toString()}`);
    const t = q.get('tab') as Tab | null;
    if (t) setTab(t);
    setNavKey((k) => k + 1);
  }, []);
  const unread = useMemo(() => unreadCount(world?.activity), [world?.activity]);

  const value: Store = {
    phase, offline, session, me, partner, world, totals, position,
    tab, setTab: (t) => setTab(t), // silent: switching pages makes no sound
    openMissionId, openMission,
    composer,
    openComposer: (preset, fromTask) => { sfx.open(); setComposer({ open: true, preset, fromTask }); },
    closeComposer: () => setComposer({ open: false }),
    safehouse, openSafehouse: (open) => { if (open) sfx.open(); setSafehouse(open); },
    memories, openMemories: (r) => { if (r && !memories) sfx.open(); setMemories(r); },
    mapFocus, showOnMap: (lat, lng) => { setMemories(null); setSafehouse(false); setTab('map'); setMapFocus({ lat, lng, at: Date.now() }); },
    arcade, openArcade: (r) => { if (r && !arcade) sfx.open(); setArcade(r); },
    pick, pickLocation, placeDraft, startAddPlace, editPlace: setPlaceDraft,
    activityOpen, openActivity: (open) => { if (open) sfx.open(); setActivityOpen(open); }, unread, navKey, go, mood, showMood,
    settingsOpen, openSettings: (open) => { if (open) { sfx.open(); setActivityOpen(false); } setSettingsOpen(open); },
    chatOpen, openChat: (open) => { if (open) { sfx.open(); setActivityOpen(false); } setChatOpen(open); },
    chatUnread, setChatUnread,
    onChat: (fn) => { chatHandlers.current.add(fn); return () => { chatHandlers.current.delete(fn); }; },
    chatTyping: () => chatLink.current?.typing(),
    overlays, dismissOverlay: () => setOverlays((o) => o.slice(1)),
    showMonthRecap: (month) => setOverlays((o) => [{ kind: 'month', month }, ...o]),
    toasts, toast, notify, refresh, act, createMission, toggleObjective, startLocation, run,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
