import type { Backend } from './types';
import type { Mission, World } from '../game/types';
import { missionRewards } from '../game/progression';
import { dayKey } from '../game/stats';

/**
 * Demo mode: the whole crew lives in this browser's localStorage.
 * Each tab plays one player, so two tabs side by side behave like two phones.
 */
const DB_KEY = 'vv-demo-db-v1';
const PLAYER_KEY = 'vv-demo-player';
export const DEMO_P1 = 'demo-alex';
export const DEMO_P2 = 'demo-sam';

type Db = World;

const uuid = () =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export function demoPhoto(seed: number, label: string): string {
  const hues = [[330, 25], [280, 340], [190, 320], [20, 300], [160, 260]];
  const [h1, h2] = hues[seed % hues.length];
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="600" height="800" viewBox="0 0 600 800">
<defs><linearGradient id="g" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${h1},90%,55%)"/><stop offset="1" stop-color="hsl(${h2},80%,25%)"/></linearGradient></defs>
<rect width="600" height="800" fill="url(#g)"/><circle cx="300" cy="470" r="150" fill="hsl(45,100%,70%)" opacity=".9"/>
<rect y="520" width="600" height="280" fill="#120a1f" opacity=".85"/>
${[0, 1, 2, 3, 4, 5, 6].map((i) => `<rect x="${i * 90 + 10}" y="${560 - (i % 3) * 50}" width="60" height="${240 + (i % 3) * 50}" fill="#1c1030"/>`).join('')}
<text x="30" y="760" font-family="Arial Black,Arial" font-size="38" fill="#fff" opacity=".9">${label}</text></svg>`;
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svg);
}

function seed(): Db {
  const now = Date.now();
  const iso = (offsetH: number) => new Date(now + offsetH * 3600_000).toISOString();
  const day = (offsetD: number) => dayKey(now + offsetD * 86_400_000);
  const crew_id = 'demo-crew';
  const base = (p: Partial<Mission>): Mission => {
    const d = p.difficulty ?? 2;
    const r = missionRewards(d);
    return {
      id: uuid(), crew_id, created_by: DEMO_P2, assignee: DEMO_P1, category: 'errand', title: '',
      briefing: '', difficulty: d, xp_reward: r.xp, cash_reward: r.cash, reward_text: '', objectives: [],
      lat: null, lng: null, place_name: '', radius_m: 150, deadline: null, is_secret: false,
      unlock_at: null, unlocked_at: null, requires_proof: false, status: 'offered', proof_path: null,
      proof_note: '', submitted_by: null, accepted_at: null, submitted_at: null, completed_at: null,
      created_at: iso(-20), updated_at: iso(-20), ...p,
    };
  };
  const obj = (...t: string[]) => t.map((text, i) => ({ id: String(i), text, done: false }));
  const done = (p: Partial<Mission>, daysAgo: number, photo?: number, label = ''): Mission =>
    base({
      status: 'completed', completed_at: iso(-24 * daysAgo), accepted_at: iso(-24 * daysAgo - 5),
      submitted_at: iso(-24 * daysAgo), submitted_by: p.assignee ?? DEMO_P1,
      proof_path: photo != null ? `demo:${photo}:${label}` : null, created_at: iso(-24 * daysAgo - 30),
      ...p,
    });

  return {
    crew: { id: crew_id, name: 'Neon Heights', invite_code: 'DEMO42', started_on: day(-612), created_at: iso(-24 * 90) },
    profiles: [
      { id: DEMO_P1, crew_id, name: 'Alex', title: 'Getaway Driver', color: '#ff2e88', avatar_path: null, share_location: true, lat: 25.7743, lng: -80.1937, location_at: iso(-0.1), created_at: iso(-2000) },
      { id: DEMO_P2, crew_id, name: 'Sam', title: 'The Mastermind', color: '#2de2e6', avatar_path: null, share_location: true, lat: 25.7891, lng: -80.1402, location_at: iso(-0.3), created_at: iso(-2000) },
    ],
    missions: [
      base({ category: 'romance', title: 'Breakfast Ambush', briefing: 'Strike at dawn. Breakfast in bed before I wake up. Coffee strength: dangerous.', difficulty: 3, objectives: obj('Wake up first', 'Make breakfast', 'Serve it in bed'), deadline: iso(16), requires_proof: true, reward_text: 'I do the dishes all weekend' }),
      base({ category: 'errand', title: 'Supply Drop', briefing: 'The safehouse fridge is empty. Restock before dinner or face the consequences.', status: 'active', accepted_at: iso(-3), objectives: [{ id: '0', text: 'Grab the list', done: true }, { id: '1', text: 'Hit the store', done: false }, { id: '2', text: 'Unload at home', done: false }], lat: 25.7682, lng: -80.2052, place_name: 'Brickell Market', deadline: iso(1.5), created_at: iso(-8) }),
      base({ created_by: DEMO_P1, assignee: DEMO_P2, category: 'date', title: 'Rooftop Rendezvous', briefing: 'Find the best skyline view in town and take me there at sunset.', difficulty: 3, status: 'active', accepted_at: iso(-10), objectives: obj('Scout the location', 'Arrive before sunset', 'Drinks with a view'), lat: 25.7907, lng: -80.13, place_name: 'South Beach rooftops', deadline: iso(50), reward_text: 'Winner picks the next movie' }),
      base({ created_by: DEMO_P1, assignee: null, category: 'heist', title: 'The Big Score', briefing: 'Full day trip, planned together. Route, budget, playlist, food. No loose ends.', difficulty: 5, status: 'active', accepted_at: iso(-30), objectives: obj('Choose the target town', 'Set the budget', 'Build the playlist', 'Execute the trip'), lat: 25.7617, lng: -80.1918, place_name: 'Downtown', deadline: iso(24 * 9) }),
      base({ category: 'adventure', title: 'Classified', briefing: 'Get to the marker. The rest will be revealed when you arrive. Bring a jacket.', difficulty: 4, is_secret: true, status: 'active', accepted_at: iso(-2), lat: 25.7814, lng: -80.187, place_name: 'Somewhere in the park', radius_m: 200, deadline: iso(30) }),
      base({ created_by: DEMO_P1, assignee: DEMO_P2, category: 'romance', title: 'Flower Run', briefing: 'Acquire flowers. Not from a gas station.', status: 'review', accepted_at: iso(-6), submitted_by: DEMO_P2, submitted_at: iso(-1), proof_path: 'demo:3:Flowers delivered', proof_note: 'Florist on 5th. You owe me.', requires_proof: true, objectives: obj('Find a florist', 'Surprise delivery') }),
      done({ category: 'date', title: 'Arcade Showdown', difficulty: 2, lat: 25.8, lng: -80.2 }, 0, 0, 'Arcade night'),
      done({ category: 'romance', title: 'The Love Letter', difficulty: 3, created_by: DEMO_P1, assignee: DEMO_P2 }, 1, 1, 'Love letter'),
      done({ category: 'adventure', title: 'Sunrise Mission', difficulty: 4, assignee: null, created_by: DEMO_P2 }, 2, 2, 'Sunrise'),
      done({ category: 'errand', title: 'Clean Getaway', difficulty: 2 }, 3),
      done({ category: 'challenge', title: '10K Steps', difficulty: 2, created_by: DEMO_P1, assignee: DEMO_P2 }, 4, 4, '10,412 steps'),
      done({ category: 'date', title: 'Night Market', difficulty: 3 }, 6, 0, 'Night market'),
      base({ category: 'challenge', title: 'Cold Plunge', status: 'failed', deadline: iso(-48), created_at: iso(-72) }),
    ],
    shop: [
      { id: uuid(), crew_id, owner: DEMO_P2, title: '20-min massage', description: 'Shoulders, back, no time-outs.', price: 800, icon: 'hand', created_at: iso(-100) },
      { id: uuid(), crew_id, owner: DEMO_P2, title: 'Breakfast in bed', description: 'Delivered with the good coffee.', price: 1500, icon: 'coffee', created_at: iso(-100) },
      { id: uuid(), crew_id, owner: DEMO_P2, title: 'You pick the movie', description: 'No vetoes. No complaints.', price: 300, icon: 'film', created_at: iso(-100) },
      { id: uuid(), crew_id, owner: DEMO_P1, title: 'Dinner on me', description: 'Anywhere you want.', price: 2000, icon: 'utensils', created_at: iso(-100) },
      { id: uuid(), crew_id, owner: DEMO_P1, title: 'Get out of chores', description: 'One full day off chores.', price: 1000, icon: 'sparkles', created_at: iso(-100) },
      { id: uuid(), crew_id, owner: DEMO_P1, title: 'Car wash service', description: 'Inside and out.', price: 600, icon: 'car', created_at: iso(-100) },
    ],
    purchases: [
      { id: uuid(), crew_id, item_id: null, buyer: DEMO_P1, seller: DEMO_P2, title: 'You pick the movie', price: 300, status: 'owned', created_at: iso(-20), redeemed_at: null },
    ],
    dailies: [1, 2, 3, 5].map((d, i) => ({
      id: uuid(), crew_id, user_id: DEMO_P1, day: day(-d), challenge_key: 'seed' + i, xp: 40, cash: 50, proof_path: null, created_at: iso(-24 * d),
    })),
  };
}

export function createDemoBackend(): Backend {
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('vv-demo') : null;
  const listeners = new Set<() => void>();
  const authListeners = new Set<(s: { userId: string; email: string } | null) => void>();

  const read = (): Db => {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) return JSON.parse(raw);
    const db = seed();
    localStorage.setItem(DB_KEY, JSON.stringify(db));
    return db;
  };
  const write = (fn: (db: Db) => void) => {
    const db = read();
    fn(db);
    localStorage.setItem(DB_KEY, JSON.stringify(db));
    channel?.postMessage('changed');
    listeners.forEach((l) => l());
  };
  channel?.addEventListener('message', () => listeners.forEach((l) => l()));
  window.addEventListener('storage', (e) => {
    if (e.key === DB_KEY) listeners.forEach((l) => l());
  });

  const me = () => sessionStorage.getItem(PLAYER_KEY) ?? DEMO_P1;
  const session = () => ({ userId: me(), email: me() + '@demo' });
  const nowIso = () => new Date().toISOString();

  return {
    mode: 'demo',
    async getSession() { return session(); },
    onAuthChange(cb) { authListeners.add(cb); return () => authListeners.delete(cb); },
    async signIn() {},
    async signUp() { return { needsConfirm: false }; },
    async signOut() {
      localStorage.removeItem(DB_KEY);
      sessionStorage.removeItem(PLAYER_KEY);
      location.reload();
    },
    async myProfile() { return read().profiles.find((p) => p.id === me()) ?? null; },
    async createCrew() {},
    async joinCrew() {},
    async load() {
      const db = read();
      return structuredClone(db);
    },
    subscribe(_cid, cb) { listeners.add(cb); return () => listeners.delete(cb); },

    async insertMission(m) {
      const full: Mission = {
        ...m, id: uuid(), crew_id: read().crew.id, created_by: me(), status: 'offered', proof_path: null,
        proof_note: '', submitted_by: null, accepted_at: null, submitted_at: null, completed_at: null,
        unlocked_at: null, created_at: nowIso(), updated_at: nowIso(),
      };
      write((db) => db.missions.unshift(full));
      return full;
    },
    async patchMission(id, patch) {
      write((db) => {
        const m = db.missions.find((x) => x.id === id);
        if (m) Object.assign(m, patch, { updated_at: nowIso() });
      });
    },
    async deleteMission(id) { write((db) => { db.missions = db.missions.filter((m) => m.id !== id); }); },
    async updateProfile(patch) {
      write((db) => { const p = db.profiles.find((x) => x.id === me()); if (p) Object.assign(p, patch); });
    },
    async updateCrew(patch) { write((db) => Object.assign(db.crew, patch)); },

    async uploadPhoto(blob) {
      const dataUrl = await new Promise<string>((res, rej) => {
        const r = new FileReader();
        r.onload = () => res(r.result as string);
        r.onerror = rej;
        r.readAsDataURL(blob);
      });
      const path = 'local:' + uuid();
      try {
        localStorage.setItem('vv-photo-' + path, dataUrl);
      } catch {
        throw new Error('Demo storage is full. Set up the real backend to keep more photos.');
      }
      return path;
    },
    async photoUrl(path) {
      if (path.startsWith('demo:')) {
        const [, n, label] = path.split(':');
        return demoPhoto(Number(n), label ?? '');
      }
      return localStorage.getItem('vv-photo-' + path) ?? demoPhoto(0, 'Missing');
    },

    async addShopItem(item) {
      write((db) => db.shop.push({ ...item, id: uuid(), crew_id: db.crew.id, owner: me(), created_at: nowIso() }));
    },
    async deleteShopItem(id) { write((db) => { db.shop = db.shop.filter((s) => s.id !== id); }); },
    async addPurchase(p) {
      write((db) => db.purchases.unshift({ ...p, id: uuid(), crew_id: db.crew.id, buyer: me(), status: 'owned', created_at: nowIso(), redeemed_at: null }));
    },
    async redeem(id) {
      write((db) => { const p = db.purchases.find((x) => x.id === id); if (p) Object.assign(p, { status: 'redeemed', redeemed_at: nowIso() }); });
    },
    async completeDaily(d) {
      write((db) => {
        if (db.dailies.some((x) => x.user_id === me() && x.day === d.day && x.challenge_key === d.challenge_key)) return;
        db.dailies.push({ ...d, id: uuid(), crew_id: db.crew.id, user_id: me(), created_at: nowIso() });
      });
    },
    async savePushSubscription() {},
    async notify() {},
    switchPlayer() {
      sessionStorage.setItem(PLAYER_KEY, me() === DEMO_P1 ? DEMO_P2 : DEMO_P1);
      authListeners.forEach((l) => l(session()));
    },
  };
}
