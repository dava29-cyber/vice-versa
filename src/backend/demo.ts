import type { Backend } from './types';
import type { Mission, MoneyEntry, SavingsSnapshot, World } from '../game/types';
import { missionRewards } from '../game/progression';
import { canAfford, dayKey } from '../game/stats';
import { canBuy, itemByKey } from '../game/room';
import { dailyChallenges } from '../game/daily';
import * as rules from '../arcade/matchLogic';
import type { Ship } from '../arcade/sea';
import { startLang } from '../i18n';
import { guardLocation } from '../game/privacy';

/**
 * Demo mode: the whole crew lives in this browser's localStorage.
 * Each tab plays one player (David or Aislinn), so two tabs side by side behave like two phones.
 */
const DB_KEY = 'vv-demo-db-v3';
const PLAYER_KEY = 'vv-demo-player';
/** Sea Battle fleets: kept apart from the rest, like the server's hidden table. */
const FLEET_KEY = 'vv-demo-fleets-v1';
export const DEMO_P1 = 'demo-david';
export const DEMO_P2 = 'demo-aislinn';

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

function rng(seedNum: number) {
  let x = seedNum >>> 0 || 1;
  return () => { x ^= x << 13; x ^= x >>> 17; x ^= x << 5; return ((x >>> 0) % 10000) / 10000; };
}

/** About eleven weeks of believable New York money for the demo players. */
function seedMoney(crew_id: string, now: number): MoneyEntry[] {
  const r = rng(20261215);
  const out: MoneyEntry[] = [];
  const add = (user_id: string, day: string, kind: 'made' | 'spent', amount: number, category: string, note = '') =>
    out.push({ id: uuid(), crew_id, user_id, day, kind, amount: Math.round(amount * 100) / 100, category, note, created_at: day + 'T20:00:00Z' });
  for (let back = 80; back >= 0; back--) {
    const d = new Date(now - back * 86_400_000);
    const day = dayKey(d);
    const dom = d.getDate();
    const weekend = d.getDay() === 0 || d.getDay() === 6;
    if (dom === 1) { add(DEMO_P1, day, 'spent', 1650, 'rent', 'Rent (my half)'); add(DEMO_P2, day, 'spent', 1650, 'rent', 'Rent (my half)'); }
    if (dom === 1 || dom === 15) add(DEMO_P1, day, 'made', 2480, 'salary', 'Paycheck');
    if (dom === 5 || dom === 20) add(DEMO_P2, day, 'made', 2260, 'salary', 'Paycheck');
    if (dom === 12) add(DEMO_P2, day, 'spent', 89, 'rent', 'Con Ed + internet');
    if (back % 9 === 3) add(DEMO_P2, day, 'made', 120 + Math.round(r() * 180), 'side', 'Photo shoot');
    if (back % 13 === 6) add(DEMO_P1, day, 'made', 75 + Math.round(r() * 100), 'side', 'Sold stuff online');
    if (!weekend) { add(DEMO_P1, day, 'spent', 5.8, 'transport', 'Subway'); add(DEMO_P2, day, 'spent', 5.8, 'transport', 'Subway'); }
    add(DEMO_P1, day, 'spent', 9 + r() * 22, 'food', r() < 0.5 ? 'Bodega lunch' : 'Coffee + bagel');
    add(DEMO_P2, day, 'spent', 7 + r() * 20, 'food', r() < 0.5 ? 'Lunch' : 'Matcha');
    if (d.getDay() === 0) add(r() < 0.5 ? DEMO_P1 : DEMO_P2, day, 'spent', 85 + r() * 70, 'groceries', 'Trader Joe’s');
    if (weekend && r() < 0.8) add(r() < 0.5 ? DEMO_P1 : DEMO_P2, day, 'spent', 60 + r() * 110, 'fun', r() < 0.5 ? 'Dinner in the Village' : 'Drinks in Williamsburg');
    if (r() < 0.12) add(r() < 0.5 ? DEMO_P1 : DEMO_P2, day, 'spent', 30 + r() * 120, 'shopping', 'SoHo');
  }
  return out;
}

/** Monthly balance updates for the joint account and each player, over the last four months. */
function seedSavings(crew_id: string, now: number): SavingsSnapshot[] {
  const out: SavingsSnapshot[] = [];
  const accounts: [string | null, string, number[]][] = [
    [null, DEMO_P1, [8200, 9100, 9850, 10600]],
    [DEMO_P1, DEMO_P1, [3400, 3650, 3900, 4150]],
    [DEMO_P2, DEMO_P2, [5200, 5600, 5900, 6300]],
  ];
  const d = new Date(now);
  for (let i = 0; i < 4; i++) {
    const day = dayKey(new Date(d.getFullYear(), d.getMonth() - 3 + i, 1, 12));
    for (const [owner, user_id, balances] of accounts) {
      out.push({ id: uuid(), crew_id, user_id, owner, day, balance: balances[i], note: '', created_at: day + 'T18:00:00Z' });
    }
  }
  return out;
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
    crew: { id: crew_id, name: 'Empire City', invite_code: 'NYC423', started_on: day(-612), monthly_goal: 1500, savings_goal: 20000, savings_goal_label: 'Japan trip', created_at: iso(-24 * 90) },
    profiles: [
      { id: DEMO_P1, crew_id, name: 'David', title: 'The Getaway Driver', color: '#5ec8ff', avatar_path: null, share_location: true, location_level: 'precise', city: 'New York', city_lat: 40.71, city_lng: -74.01, time_zone: 'America/New_York', lat: 40.7411, lng: -73.9897, location_at: iso(-0.1), locale: startLang(), created_at: iso(-2000) },
      { id: DEMO_P2, crew_id, name: 'Aislinn', title: 'The Mastermind', color: '#ff7eb6', avatar_path: null, share_location: true, location_level: 'approx', city: 'New York', city_lat: 40.71, city_lng: -74.01, time_zone: 'America/New_York', lat: 40.72, lng: -73.98, location_at: iso(-0.3), locale: startLang(), created_at: iso(-2000) },
    ],
    missions: [
      base({ category: 'romance', title: 'Breakfast Ambush', briefing: 'Strike at dawn. Breakfast in bed before I wake up. Bagels from the good place, not the corner one.', difficulty: 3, objectives: obj('Wake up first', 'Bagel run', 'Serve it in bed'), deadline: iso(16), requires_proof: true, reward_text: 'I do the dishes all weekend' }),
      base({ category: 'errand', title: 'Supply Drop', briefing: 'The fridge is empty. Restock before dinner or face the consequences.', status: 'active', accepted_at: iso(-3), objectives: [{ id: '0', text: 'Grab the list', done: true }, { id: '1', text: 'Hit Whole Foods', done: false }, { id: '2', text: 'Unload at home', done: false }], lat: 40.7353, lng: -73.9903, place_name: 'Whole Foods, Union Square', deadline: iso(1.5), created_at: iso(-8) }),
      base({ created_by: DEMO_P1, assignee: DEMO_P2, category: 'date', title: 'Rooftop Rendezvous', briefing: 'Find the best skyline view in Manhattan and take me there at sunset.', difficulty: 3, status: 'active', accepted_at: iso(-10), objectives: obj('Scout the rooftop', 'Arrive before sunset', 'Drinks with a view'), lat: 40.7593, lng: -73.9794, place_name: 'Top of the Rock', deadline: iso(50), reward_text: 'Winner picks the next movie' }),
      base({ created_by: DEMO_P1, assignee: null, category: 'heist', title: 'The Big Score', briefing: 'Plan the perfect Brooklyn day together: DUMBO, the bridge, pizza, sunset. No loose ends.', difficulty: 5, status: 'active', accepted_at: iso(-30), objectives: obj('Pick the route', 'Set the budget', 'Build the playlist', 'Execute the day'), lat: 40.7033, lng: -73.9881, place_name: 'DUMBO', deadline: iso(24 * 9) }),
      base({ category: 'adventure', title: 'Classified', briefing: 'Meet me at Bow Bridge at 6. Bring a jacket. That’s all you get.', difficulty: 4, is_secret: true, status: 'active', accepted_at: iso(-2), lat: 40.7756, lng: -73.9719, place_name: 'Somewhere in Central Park', radius_m: 200, deadline: iso(30) }),
      base({ created_by: DEMO_P1, assignee: DEMO_P2, category: 'romance', title: 'Flower Run', briefing: 'Acquire flowers. Not from the bodega.', status: 'review', accepted_at: iso(-6), submitted_by: DEMO_P2, submitted_at: iso(-1), proof_path: 'demo:3:Flowers delivered', proof_note: 'Union Square greenmarket. You owe me.', requires_proof: true, objectives: obj('Find a florist', 'Surprise delivery') }),
      done({ category: 'date', title: 'Arcade Showdown', difficulty: 2, lat: 40.7187, lng: -73.9579, place_name: 'Williamsburg' }, 0, 0, 'Arcade night'),
      done({ category: 'romance', title: 'The Love Letter', difficulty: 3, created_by: DEMO_P1, assignee: DEMO_P2 }, 1, 1, 'Love letter'),
      done({ category: 'adventure', title: 'Sunrise on the Bridge', difficulty: 4, assignee: null, created_by: DEMO_P2, lat: 40.7061, lng: -73.9969 }, 2, 2, 'Brooklyn Bridge'),
      done({ category: 'errand', title: 'Laundry Heist', difficulty: 2 }, 3),
      done({ category: 'challenge', title: '10K Steps', difficulty: 2, created_by: DEMO_P1, assignee: DEMO_P2 }, 4, 4, '10,412 steps'),
      done({ category: 'date', title: 'Pizza Crawl', difficulty: 3, lat: 40.7306, lng: -74.0027 }, 6, 0, 'Pizza crawl'),
      base({ category: 'challenge', title: 'Cold Plunge', status: 'failed', deadline: iso(-48), created_at: iso(-72) }),
    ],
    shop: [
      { id: uuid(), crew_id, owner: DEMO_P2, title: '20-min massage', description: 'Shoulders, back, no time-outs.', price: 800, icon: 'hand', created_at: iso(-100) },
      { id: uuid(), crew_id, owner: DEMO_P2, title: 'Breakfast in bed', description: 'Delivered with the good coffee.', price: 1500, icon: 'coffee', created_at: iso(-100) },
      { id: uuid(), crew_id, owner: DEMO_P2, title: 'You pick the movie', description: 'No vetoes. No complaints.', price: 300, icon: 'film', created_at: iso(-100) },
      { id: uuid(), crew_id, owner: DEMO_P1, title: 'Dinner on me', description: 'Anywhere in the city.', price: 2000, icon: 'utensils', created_at: iso(-100) },
      { id: uuid(), crew_id, owner: DEMO_P1, title: 'Get out of chores', description: 'One full day off chores.', price: 1000, icon: 'sparkles', created_at: iso(-100) },
      { id: uuid(), crew_id, owner: DEMO_P1, title: 'Laundry service', description: 'I carry it to the laundromat. Both ways.', price: 600, icon: 'bag', created_at: iso(-100) },
    ],
    purchases: [
      { id: uuid(), crew_id, item_id: null, buyer: DEMO_P1, seller: DEMO_P2, title: 'You pick the movie', price: 300, status: 'owned', created_at: iso(-20), redeemed_at: null },
    ],
    dailies: [1, 2, 3, 5].map((d, i) => ({
      id: uuid(), crew_id, user_id: DEMO_P1, day: day(-d), challenge_key: 'seed' + i, xp: 40, cash: 50, proof_path: null, created_at: iso(-24 * d),
    })),
    money: seedMoney(crew_id, now),
    places: [
      { id: uuid(), crew_id, user_id: DEMO_P1, name: 'Home', kind: 'home', lat: 40.672, lng: -73.9778, address: 'Park Slope, Brooklyn', created_at: iso(-500) },
      { id: uuid(), crew_id, user_id: DEMO_P1, name: 'Office', kind: 'work', lat: 40.7411, lng: -73.9897, address: 'Flatiron', created_at: iso(-500) },
      { id: uuid(), crew_id, user_id: DEMO_P1, name: 'Gym', kind: 'gym', lat: 40.7445, lng: -73.9965, address: 'Chelsea', created_at: iso(-400) },
      { id: uuid(), crew_id, user_id: DEMO_P2, name: 'Studio', kind: 'work', lat: 40.7233, lng: -74.003, address: 'SoHo', created_at: iso(-500) },
      { id: uuid(), crew_id, user_id: DEMO_P2, name: 'Pottery class', kind: 'hobby', lat: 40.715, lng: -73.96, address: 'Williamsburg', created_at: iso(-300) },
    ],
    gifts: [
      { id: uuid(), crew_id, giver: DEMO_P1, recipient: DEMO_P2, achievement_id: 'ten', text: 'Dinner anywhere you like', surprise: false, unlocked_at: null, redeemed_at: null, created_at: iso(-100) },
      { id: uuid(), crew_id, giver: DEMO_P2, recipient: DEMO_P1, achievement_id: 'streak7', text: 'Weekend upstate, all planned by me', surprise: true, unlocked_at: null, redeemed_at: null, created_at: iso(-100) },
    ],
    savings: seedSavings(crew_id, now),
    room: [
      { id: uuid(), crew_id, item_key: 'couch_thrift', bought_by: DEMO_P1, price: 600, placed: true, created_at: iso(-24 * 20) },
      { id: uuid(), crew_id, item_key: 'rug_neon', bought_by: DEMO_P2, price: 400, placed: true, created_at: iso(-24 * 12) },
      { id: uuid(), crew_id, item_key: 'plant_monstera', bought_by: DEMO_P2, price: 250, placed: true, created_at: iso(-24 * 5) },
    ],
    games: [],
    events: [
      { id: uuid(), crew_id, created_by: DEMO_P2, title: 'Dinner at Carbone', day: day(2), at_time: '20:00', yearly: false, place_id: null, note: 'Table for two, ask for the spicy rigatoni.', created_at: iso(-30) },
      { id: uuid(), crew_id, created_by: DEMO_P1, title: 'Knicks game', day: day(9), at_time: '19:30', yearly: false, place_id: null, note: '', created_at: iso(-50) },
      { id: uuid(), crew_id, created_by: DEMO_P1, title: 'Aislinn’s birthday', day: day(16 - 365 * 29), yearly: true, at_time: null, place_id: null, note: '', created_at: iso(-200) },
    ],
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
  const fleets = (): Record<string, Ship[]> => JSON.parse(localStorage.getItem(FLEET_KEY) ?? '{}');
  /** Change one game by the server's rules; a refused move changes nothing. */
  const game = (id: string, fn: (m: NonNullable<Db['games']>[number]) => void) => {
    const m = structuredClone((read().games ?? []).find((g) => g.id === id));
    if (!m) throw new Error('That game isn’t here');
    fn(m);
    write((db) => { db.games = (db.games ?? []).map((g) => (g.id === id ? m : g)); });
  };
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
      localStorage.removeItem(FLEET_KEY);
      sessionStorage.removeItem(PLAYER_KEY);
      location.reload();
    },
    async myProfile() { return read().profiles.find((p) => p.id === me()) ?? null; },
    async createCrew() {},
    async joinCrew() {},
    async load() {
      const db = structuredClone(read());
      return { ...db, places: db.places ?? [], gifts: db.gifts ?? [], savings: db.savings ?? [], room: db.room ?? [], games: db.games ?? [], events: db.events ?? [] };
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
    async tickObjective(id, objective, done) {
      write((db) => {
        const m = db.missions.find((x) => x.id === id);
        if (!m) throw new Error('Mission not found');
        m.objectives = m.objectives.map((o) => (o.id === objective ? { ...o, done } : o));
        m.updated_at = nowIso();
      });
    },
    async revealMission(id) {
      write((db) => { const m = db.missions.find((x) => x.id === id); if (m && !m.unlocked_at) m.unlocked_at = nowIso(); });
    },
    async updateProfile(patch) {
      write((db) => {
        const i = db.profiles.findIndex((x) => x.id === me());
        if (i >= 0) db.profiles[i] = guardLocation({ ...db.profiles[i], ...patch }, db.profiles[i]);
      });
    },
    async updateCrew(patch) { write((db) => Object.assign(db.crew, patch)); },
    async deleteAccount() { await this.signOut(); }, // the demo couple lives only in this browser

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
    async buyItem(itemId) {
      const db0 = read();
      const item = db0.shop.find((x) => x.id === itemId);
      if (!item) throw new Error('That reward is no longer in the shop');
      if (item.owner === me()) throw new Error('You can’t buy your own reward');
      if (!canAfford({ ...db0, places: [], gifts: [], savings: [], room: db0.room ?? [] } as World, me(), item.price)) throw new Error('Not enough mission cash yet');
      write((db) => db.purchases.unshift({ item_id: item.id, seller: item.owner, title: item.title, price: item.price, id: uuid(), crew_id: db.crew.id, buyer: me(), status: 'owned', created_at: nowIso(), redeemed_at: null }));
    },
    async redeem(id) {
      write((db) => { const p = db.purchases.find((x) => x.id === id); if (p) Object.assign(p, { status: 'redeemed', redeemed_at: nowIso() }); });
    },
    async completeDaily(day, key) {
      const c = dailyChallenges(me(), day).find((x) => x.key === key);
      if (!c) throw new Error('That is not one of today’s challenges');
      write((db) => {
        if (db.dailies.some((x) => x.user_id === me() && x.day === day && x.challenge_key === key)) return;
        db.dailies.push({ day, challenge_key: key, xp: c.xp, cash: c.cash, proof_path: null, id: uuid(), crew_id: db.crew.id, user_id: me(), created_at: nowIso() });
      });
    },
    async addMoney(e) {
      write((db) => { db.money ??= []; db.money.push({ ...e, id: uuid(), crew_id: db.crew.id, user_id: me(), created_at: nowIso() }); });
    },
    async updateMoney(id, patch) {
      write((db) => { const x = db.money?.find((e) => e.id === id && e.user_id === me()); if (x) Object.assign(x, patch); });
    },
    async deleteMoney(id) { write((db) => { db.money = (db.money ?? []).filter((x) => x.id !== id); }); },
    async addPlace(pl) {
      write((db) => { (db.places ??= []).push({ ...pl, id: uuid(), crew_id: db.crew.id, user_id: me(), created_at: nowIso() }); });
    },
    async updatePlace(id, patch) {
      write((db) => { const x = db.places?.find((p) => p.id === id); if (x) Object.assign(x, patch); });
    },
    async deletePlace(id) { write((db) => { db.places = (db.places ?? []).filter((p) => p.id !== id); }); },
    async addEvent(e) {
      const id = uuid();
      write((db) => { (db.events ??= []).push({ ...e, id, crew_id: db.crew.id, created_by: me(), created_at: nowIso() }); });
      return id;
    },
    async updateEvent(id, patch) {
      write((db) => { const x = db.events?.find((v) => v.id === id); if (x) Object.assign(x, patch); });
    },
    async deleteEvent(id) { write((db) => { db.events = (db.events ?? []).filter((v) => v.id !== id); }); },
    async setGift(g) {
      write((db) => {
        const cur = (db.gifts ??= []).find((x) => x.recipient === g.recipient && x.achievement_id === g.achievement_id);
        if (cur?.unlocked_at) throw new Error('This gift is already unlocked. It can’t be changed now.');
        if (cur) Object.assign(cur, g, { giver: me() }); // same row, same unlock state, like the server
        else db.gifts.push({ ...g, id: uuid(), crew_id: db.crew.id, giver: me(), unlocked_at: null, redeemed_at: null, created_at: nowIso() });
      });
    },
    async deleteGift(id) {
      const g = read().gifts?.find((x) => x.id === id);
      if (g?.unlocked_at) throw new Error('This gift is already unlocked. It can’t be removed now.');
      write((db) => { db.gifts = (db.gifts ?? []).filter((x) => x.id !== id); });
    },
    async unlockGift(id) {
      let text = '';
      write((db) => { const g = db.gifts?.find((x) => x.id === id); if (g) { g.unlocked_at ??= nowIso(); text = g.text; } });
      return text;
    },
    async redeemGift(id) {
      write((db) => { const g = db.gifts?.find((x) => x.id === id); if (g && g.unlocked_at && !g.redeemed_at) g.redeemed_at = nowIso(); });
    },
    async addSavings(s) {
      write((db) => { (db.savings ??= []).push({ ...s, id: uuid(), crew_id: db.crew.id, user_id: me(), created_at: nowIso() }); });
    },
    async updateSavings(id, patch) {
      write((db) => { const x = db.savings?.find((e) => e.id === id && e.user_id === me()); if (x) Object.assign(x, patch); });
    },
    async buyRoomItem(key) {
      const db0 = read();
      const def = itemByKey(key);
      if (!def) throw new Error('That isn’t in the safehouse catalog');
      const w = { ...db0, places: db0.places ?? [], gifts: db0.gifts ?? [], savings: db0.savings ?? [], room: db0.room ?? [] } as World;
      const ok = canBuy(def, w, me());
      if (!ok.ok) throw new Error(ok.reason);
      write((db) => {
        db.room ??= [];
        for (const r of db.room) if (itemByKey(r.item_key)?.slot === def.slot) r.placed = false;
        db.room.push({ id: uuid(), crew_id: db.crew.id, item_key: key, bought_by: me(), price: def.price, placed: true, created_at: nowIso() });
      });
    },
    async placeRoomItem(key, placed) {
      write((db) => {
        const slot = itemByKey(key)?.slot;
        for (const r of db.room ?? []) {
          if (r.item_key === key) r.placed = placed;
          else if (placed && itemByKey(r.item_key)?.slot === slot) r.placed = false;
        }
      });
    },
    async deleteSavings(id) { write((db) => { db.savings = (db.savings ?? []).filter((x) => x.id !== id); }); },
    async inviteGame(kind, start) {
      const db0 = read();
      const opp = db0.profiles.find((p) => p.id !== me())?.id ?? null;
      const m = rules.newDuel(kind, db0.crew.id, me(), opp, db0.games ?? [], start);
      write((db) => { (db.games ??= []).unshift(m); });
      return m.id;
    },
    async answerGame(id, accept) { game(id, (m) => rules.answer(m, me(), accept)); },
    async leaveGame(id) { game(id, (m) => rules.leave(m, me())); },
    async gameMove(id, atSeq, mv, state, nextTurn, winner) { game(id, (m) => rules.move(m, me(), atSeq, mv, state, nextTurn, winner ?? null)); },
    async soloScore(kind, score) {
      if (kind !== 'skyline') throw new Error('That game has no solo mode');
      write((db) => {
        (db.games ??= []).unshift({ id: uuid(), crew_id: db.crew.id, game: kind, mode: 'solo', created_by: me(), opponent: null, status: 'done',
          turn: null, state: {}, last_move: null, seq: 0, winner: me(), score, created_at: nowIso(), updated_at: nowIso() });
      });
    },
    async seaPlace(id, ships) {
      const f = fleets();
      game(id, (m) => rules.seaPlace(m, me(), ships, f));
      localStorage.setItem(FLEET_KEY, JSON.stringify(f));
    },
    async seaFire(id, cell) {
      let out: ReturnType<typeof rules.seaFire> | null = null;
      game(id, (m) => { out = rules.seaFire(m, me(), cell, fleets()); });
      return out!;
    },
    async seaFleets(id) {
      const m = (read().games ?? []).find((g) => g.id === id);
      return m ? rules.visibleFleets(m, me(), fleets()) : [];
    },
    async getGame(id) { return structuredClone((read().games ?? []).find((g) => g.id === id) ?? null); },
    watchGame(id, _me, cb) {
      const l = () => { const m = (read().games ?? []).find((g) => g.id === id); if (m) cb(structuredClone(m)); };
      listeners.add(l);
      return { stop: () => { listeners.delete(l); }, here: () => false };
    },
    async savePushSubscription() {},
    async notify() {},
    switchPlayer() {
      sessionStorage.setItem(PLAYER_KEY, me() === DEMO_P1 ? DEMO_P2 : DEMO_P1);
      authListeners.forEach((l) => l(session()));
    },
  };
}
