import { createVDemo } from '../v/demo';
import type { Backend } from './types';
import type { Decision, DecisionAnswer, DecisionOption, FutureGoal, Memory, GoalMove, Mission, MoneyEntry, Recurring, SavingsGoal, SavingsSnapshot, Task, TaskList, World, NotificationPrefs, ChatMessage, ChatReaction, ChatRead } from '../game/types';
import { CHAT_MAX, DEFAULT_PREFS, MAX_MEMORY_PHOTOS, MEMORY_KINDS, REACTIONS } from '../game/types';
import { cardTarget, unreadCount as chatUnreadCount } from '../game/chat';
import { activityFromChange, addActivity } from '../game/activity';
import { nextDueAfter } from '../game/planner';
import { addDays, nextDue } from '../game/finance';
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

type DemoChat = { messages: ChatMessage[]; reactions: ChatReaction[]; reads: ChatRead[] };
type Db = World & { prefs?: Record<string, NotificationPrefs>; chat?: DemoChat };

/** Demo tables the feed watches, and their names on the server (see src/game/activity.ts). */
const FEED_TABLES: [(db: Db) => unknown[] | undefined, string][] = [
  ...([
    ['events', 'events'], ['savings', 'savings_snapshots'], ['goals', 'savings_goals'], ['goalMoves', 'goal_moves'],
    ['recurring', 'recurring'], ['futures', 'future_goals'], ['decisions', 'decisions'], ['tasks', 'tasks'],
    ['memories', 'memories'], ['room', 'room_items'], ['missions', 'missions'], ['games', 'game_matches'],
  ] as [keyof World, string][]).map(([key, table]): [(db: Db) => unknown[] | undefined, string] => [(db) => db[key] as unknown[] | undefined, table]),
  [(db) => db.chat?.messages, 'chat_messages'],
  [(db) => db.chat?.reactions, 'chat_reactions'],
];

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
    out.push({
      id: uuid(), crew_id, user_id, day, kind, amount: Math.round(amount * 100) / 100, category, note, created_at: day + 'T20:00:00Z',
      scope: kind === 'spent' && (category === 'rent' || category === 'groceries' || category === 'fun') ? 'shared' : 'personal',
    });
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

/** Budgets, bills, incomes and goals for the demo couple, dated around today. */
function seedFinance(crew_id: string, now: number): Pick<World, 'categories' | 'budgets' | 'recurring' | 'goals' | 'goalMoves'> {
  const d = new Date(now);
  const at = (monthOffset: number, dom: number) => dayKey(new Date(d.getFullYear(), d.getMonth() + monthOffset, dom, 12));
  /** The latest day `dom` on or before today. */
  const lastOn = (dom: number) => at(d.getDate() >= dom ? 0 : -1, dom);
  const iso = dayKey(now) + 'T09:00:00Z';
  const bill = (p: Partial<Recurring> & Pick<Recurring, 'name' | 'amount' | 'kind'>): Recurring => ({
    id: uuid(), crew_id, user_id: DEMO_P1, owner: null, category: 'other', cadence: 'monthly', first_due: at(-3, 1),
    end_day: null, paid_through: null, remind: true, created_at: iso, updated_at: iso, ...p,
  });
  const cat = { id: uuid(), crew_id, user_id: DEMO_P2, kind: 'spent' as const, label: 'Cat stuff', icon: 'heart', archived: false, created_at: iso };
  const goal = (p: Partial<SavingsGoal> & Pick<SavingsGoal, 'title' | 'target'>): SavingsGoal => ({
    id: uuid(), crew_id, user_id: DEMO_P1, owner: null, target_day: null, tracks: 'set_aside', note: '', done_at: null,
    created_at: at(-4, 1) + 'T12:00:00Z', updated_at: iso, ...p,
  });
  const japan = goal({ title: 'Japan trip', target: 20000, tracks: 'total', target_day: at(9, 1) });
  const rainy = goal({ title: 'Rainy-day fund', target: 6000, target_day: at(8, 1), note: 'Three months of rent.' });
  const camera = goal({ title: 'New camera', target: 1800, owner: DEMO_P2, user_id: DEMO_P2 });
  const move = (g: SavingsGoal, day: string, amount: number, user_id = DEMO_P1): GoalMove =>
    ({ id: uuid(), crew_id, goal_id: g.id, user_id, day, amount, note: '', created_at: day + 'T19:00:00Z' });
  return {
    categories: [cat],
    budgets: [
      { id: uuid(), crew_id, user_id: DEMO_P2, owner: null, category: 'groceries', amount: 450, created_at: iso, updated_at: iso },
      { id: uuid(), crew_id, user_id: DEMO_P1, owner: null, category: 'fun', amount: 400, created_at: iso, updated_at: iso },
      { id: uuid(), crew_id, user_id: DEMO_P1, owner: DEMO_P1, category: null, amount: 900, created_at: iso, updated_at: iso },
      { id: uuid(), crew_id, user_id: DEMO_P2, owner: DEMO_P2, category: 'food', amount: 350, created_at: iso, updated_at: iso },
    ],
    recurring: [
      bill({ name: 'Rent', amount: 3300, kind: 'spent', category: 'rent', first_due: at(-3, 1), paid_through: lastOn(1) }),
      bill({ name: 'Con Ed + internet', amount: 89, kind: 'spent', category: 'rent', first_due: at(-3, 12), paid_through: lastOn(12), user_id: DEMO_P2 }),
      bill({ name: 'Phone plan', amount: 45, kind: 'spent', category: 'other', owner: DEMO_P2, user_id: DEMO_P2, first_due: dayKey(now - 2 * 86_400_000) }),
      bill({ name: 'Streaming', amount: 15.49, kind: 'spent', category: 'fun', owner: DEMO_P1, first_due: dayKey(now + 3 * 86_400_000) }),
      bill({ name: 'Renter’s insurance', amount: 180, kind: 'spent', category: 'rent', cadence: 'yearly', first_due: dayKey(now + 20 * 86_400_000) }),
      bill({ name: 'Paycheck', amount: 2480, kind: 'made', category: 'salary', owner: DEMO_P1, first_due: at(-3, 1), paid_through: lastOn(1) }),
      bill({ name: 'Paycheck (15th)', amount: 2480, kind: 'made', category: 'salary', owner: DEMO_P1, first_due: at(-3, 15), paid_through: lastOn(15) }),
      bill({ name: 'Paycheck', amount: 2260, kind: 'made', category: 'salary', owner: DEMO_P2, user_id: DEMO_P2, first_due: at(-3, 5), paid_through: lastOn(5) }),
      bill({ name: 'Paycheck (20th)', amount: 2260, kind: 'made', category: 'salary', owner: DEMO_P2, user_id: DEMO_P2, first_due: at(-3, 20), paid_through: lastOn(20) }),
    ],
    goals: [japan, rainy, camera],
    goalMoves: [
      move(rainy, at(-3, 2), 1200), move(rainy, at(-2, 2), 500, DEMO_P2), move(rainy, at(-1, 2), 500), move(rainy, lastOn(2), 500, DEMO_P2),
      move(camera, at(-2, 21), 300, DEMO_P2), move(camera, at(-1, 21), 250, DEMO_P2),
    ],
  };
}

/** To-dos, chores and two shopping lists for the demo couple, dated around today. */
function seedPlanner(crew_id: string, now: number): Pick<World, 'tasks' | 'lists'> {
  const day = (offsetD: number) => dayKey(now + offsetD * 86_400_000);
  const iso = (offsetH: number) => new Date(now + offsetH * 3600_000).toISOString();
  const groceries: TaskList = { id: uuid(), crew_id, created_by: DEMO_P2, title: 'Groceries', kind: 'grocery', archived: false, created_at: iso(-72), updated_at: iso(-72) };
  const target: TaskList = { id: uuid(), crew_id, created_by: DEMO_P1, title: 'Target run', kind: 'shopping', archived: false, created_at: iso(-48), updated_at: iso(-48) };
  let k = 0;
  const task = (p: Partial<Task> & Pick<Task, 'title'>): Task => ({
    id: uuid(), crew_id, created_by: DEMO_P1, list_id: null, note: '', assignee: null, due_day: null, at_time: null,
    repeat: 'none', repeat_anchor: null, remind: false, done_at: null, done_by: null, last_done_on: null, last_done_by: null,
    mission_id: null, created_at: iso(-60 + k++), updated_at: iso(-60), ...p,
  });
  const chore = (title: string, due: string, repeat: Task['repeat'], assignee: string | null, p: Partial<Task> = {}) =>
    task({ title, due_day: due, repeat, repeat_anchor: due, assignee, ...p });
  const item = (list: TaskList, title: string, done = false, by = DEMO_P2) =>
    task({ title, list_id: list.id, created_by: by, ...(done ? { done_at: iso(-20), done_by: by } : {}) });
  return {
    lists: [groceries, target],
    tasks: [
      chore('Take out the recycling', day(0), 'weekly', DEMO_P1),
      chore('Laundry', day(2), 'weekly', DEMO_P2, { created_by: DEMO_P2 }),
      chore('Water the plants', day(1), 'weekly', null, { created_by: DEMO_P2, last_done_on: day(-6), last_done_by: DEMO_P2 }),
      chore('Pay the cleaner', day(5), 'monthly', null),
      task({ title: 'Call the landlord about the sink', note: 'The kitchen faucet drips.', assignee: DEMO_P1, due_day: day(-1), remind: true, created_by: DEMO_P2 }),
      task({ title: 'Book the dentist', assignee: DEMO_P2, created_by: DEMO_P2 }),
      task({ title: 'Plan Mom’s birthday dinner', note: 'Somewhere with a view.', due_day: day(10) }),
      task({ title: 'Renew passport photos', assignee: DEMO_P1, done_at: iso(-26), done_by: DEMO_P1 }),
      item(groceries, 'Oat milk'), item(groceries, 'Eggs'), item(groceries, 'Avocados', false, DEMO_P1),
      item(groceries, 'Paper towels'), item(groceries, 'Coffee beans', true),
      item(target, 'Shower curtain', false, DEMO_P1), item(target, 'Light bulbs', false, DEMO_P1), item(target, 'Birthday card for Mom', false, DEMO_P1),
    ],
  };
}

/** Two bigger goals for the demo couple: the Japan trip (backed by its savings goal) and a home of their own. */
function seedFuture(crew_id: string, now: number, goals: SavingsGoal[]): Pick<World, 'futures' | 'tasks'> {
  const day = (offsetD: number) => dayKey(now + offsetD * 86_400_000);
  const iso = (offsetH: number) => new Date(now + offsetH * 3600_000).toISOString();
  const japanSaving = goals.find((g) => g.title === 'Japan trip' && g.owner == null);
  const japan: FutureGoal = {
    id: uuid(), crew_id, created_by: DEMO_P2, title: 'Two weeks in Japan', note: 'Tokyo, Kyoto, and one night in a ryokan.', icon: 'plane',
    target_day: japanSaving?.target_day ?? day(270), savings_goal_id: japanSaving?.id ?? null, done_at: null, created_at: iso(-24 * 60), updated_at: iso(-24 * 60),
  };
  const home: FutureGoal = {
    id: uuid(), crew_id, created_by: DEMO_P1, title: 'Our own place', note: 'Two bedrooms, near a park, a kitchen we both fit in.', icon: 'home',
    target_day: day(540), savings_goal_id: null, done_at: null, created_at: iso(-24 * 40), updated_at: iso(-24 * 40),
  };
  let k = 0;
  const step = (g: FutureGoal, title: string, p: Partial<Task> = {}): Task => ({
    id: uuid(), crew_id, created_by: g.created_by, list_id: null, title, note: '', assignee: null, due_day: null, at_time: null,
    repeat: 'none', repeat_anchor: null, remind: false, done_at: null, done_by: null, last_done_on: null, last_done_by: null,
    mission_id: null, goal_id: g.id, created_at: iso(-24 * 30 + k++), updated_at: iso(-24 * 30), ...p,
  });
  return {
    futures: [japan, home],
    tasks: [
      step(japan, 'Renew our passports', { assignee: DEMO_P1, done_at: iso(-24 * 12), done_by: DEMO_P1 }),
      step(japan, 'Pick the cities', { done_at: iso(-24 * 5), done_by: DEMO_P2 }),
      step(japan, 'Book the flights', { assignee: DEMO_P1, due_day: day(45) }),
      step(japan, 'Learn 50 words of Japanese', { assignee: DEMO_P2 }),
      step(home, 'Check our credit scores', { done_at: iso(-24 * 20), done_by: DEMO_P1 }),
      step(home, 'Talk to a mortgage broker', { assignee: DEMO_P1, due_day: day(14) }),
      step(home, 'Make a list of must-haves', { assignee: DEMO_P2 }),
      step(home, 'Visit five open houses'),
    ],
  };
}

/** Two decisions: one Aislinn has answered (David's turn), one they made last month. */
/** A few memories the demo couple added by hand: a first date, moving in, a weekend away, last winter. */
function seedMemories(crew_id: string, now: number, startedOn: string): Memory[] {
  const day = (offsetD: number) => dayKey(now + offsetD * 86_400_000);
  const iso = (offsetH: number) => new Date(now + offsetH * 3600_000).toISOString();
  const m = (p: Partial<Memory> & Pick<Memory, 'title' | 'day' | 'kind'>): Memory => ({
    id: uuid(), crew_id, created_by: DEMO_P2, note: '', end_day: null, photos: [], place_name: '', lat: null, lng: null,
    created_at: iso(-24 * 3), updated_at: iso(-24 * 3), ...p,
  });
  return [
    m({ title: 'Our first date', day: startedOn, kind: 'date', note: 'You got pepperoni, I got plain cheese. Still the best slice in the city.',
      photos: ['demo:3:First slice'], place_name: 'Joe’s Pizza, Carmine St', lat: 40.7305, lng: -74.0028 }),
    m({ title: 'Moved in together', day: day(-300), kind: 'home', created_by: DEMO_P1, note: 'Forty boxes and one couch that didn’t fit up the stairs.',
      photos: ['demo:1:Moving day'], place_name: 'Our place, Astoria', lat: 40.7644, lng: -73.9235 }),
    m({ title: 'Ice skating at Bryant Park', day: day(-365), kind: 'date', photos: ['demo:2:Bryant Park'], place_name: 'Bryant Park', lat: 40.7536, lng: -73.9832 }),
    m({ title: 'Montauk weekend', day: day(-140), end_day: day(-138), kind: 'trip', created_by: DEMO_P1, note: 'Rain on Saturday, sun on Sunday. Worth it.',
      photos: ['demo:4:Montauk', 'demo:0:Lighthouse', 'demo:2:Lobster roll'], place_name: 'Montauk', lat: 41.0359, lng: -71.9545 }),
  ];
}

/** As money_entries_private on the server: only your own money can be kept to yourself. */
function checkPrivate(e: { scope?: string; private?: boolean }) {
  if (e.private && e.scope === 'shared') throw new Error('Shared money is seen by both of you');
}

function seedDecisions(crew_id: string, now: number): Pick<World, 'decisions' | 'decisionOptions' | 'decisionAnswers'> {
  const day = (offsetD: number) => dayKey(now + offsetD * 86_400_000);
  const iso = (offsetH: number) => new Date(now + offsetH * 3600_000).toISOString();
  const nye: Decision = {
    id: uuid(), crew_id, created_by: DEMO_P2, title: 'Where to spend New Year’s', note: 'We said we’d book something this week.', due_day: day(4),
    answered: [DEMO_P2], final_option_id: null, final_note: '', decided_at: null, decided_by: null, created_at: iso(-30), updated_at: iso(-6),
  };
  const pet: Decision = {
    id: uuid(), crew_id, created_by: DEMO_P1, title: 'A cat or a dog first', note: '', due_day: null,
    answered: [DEMO_P1, DEMO_P2].sort(), final_option_id: null, final_note: 'A dog, once we have a place with a yard. The cat can wait.',
    decided_at: iso(-24 * 20), decided_by: DEMO_P2, created_at: iso(-24 * 30), updated_at: iso(-24 * 20),
  };
  let k = 0;
  const opt = (d: Decision, title: string, cost: number | null, note = '', by = d.created_by): DecisionOption =>
    ({ id: uuid(), crew_id, decision_id: d.id, created_by: by, title, note, cost, created_at: iso(-29 + k++), updated_at: iso(-29) });
  const party = opt(nye, 'House party at Maya’s', 40, 'Bring a bottle.');
  const cabin = opt(nye, 'Cabin upstate', 620, 'Two nights, fireplace, no signal.');
  const ball = opt(nye, 'Times Square ball drop', 0, 'Nine hours in the cold.', DEMO_P1);
  const dinner = opt(nye, 'Dinner, then home by midnight', 260, '', DEMO_P1);
  const cat = opt(pet, 'A cat', 900), dog = opt(pet, 'A dog', 2200);
  pet.final_option_id = dog.id;
  const ans = (d: Decision, user_id: string, scores: Record<string, number>, p: Partial<DecisionAnswer> = {}): DecisionAnswer => ({
    id: uuid(), crew_id, decision_id: d.id, user_id, scores, priorities: '', concerns: '', compromise: '', max_cost: null,
    submitted_at: iso(-6), created_at: iso(-7), updated_at: iso(-6), ...p,
  });
  return {
    decisions: [nye, pet],
    decisionOptions: [party, cabin, ball, dinner, cat, dog],
    decisionAnswers: [
      ans(nye, DEMO_P2, { [party.id]: 3, [cabin.id]: 5, [ball.id]: 1, [dinner.id]: 4 }, {
        priorities: 'Just us, somewhere quiet.', concerns: 'Crowds, and spending a lot right before the trip fund.', compromise: 'Dinner out is fine if we skip the party.', max_cost: 700,
      }),
      ans(pet, DEMO_P1, { [cat.id]: 3, [dog.id]: 5 }, { priorities: 'Something to run with.', submitted_at: iso(-24 * 22) }),
      ans(pet, DEMO_P2, { [cat.id]: 4, [dog.id]: 4 }, { concerns: 'Our place is small.', compromise: 'A dog, but after we move.', submitted_at: iso(-24 * 21) }),
    ],
  };
}

/** A short conversation over two days: text, a photo, a reply, a reaction, Aislinn's invitation, one unread. */
function seedChat(crew_id: string, now: number, carbone: string | undefined): DemoChat {
  const iso = (offsetH: number) => new Date(now + offsetH * 3600_000).toISOString();
  const m = (sender: string, h: number, p: Partial<ChatMessage>): ChatMessage => ({
    id: uuid(), crew_id, sender, body: '', media: null, media_kind: null, media_w: null, media_h: null, reply_to: null,
    card_type: null, card_id: null, system: null, client_id: null, created_at: iso(h), edited_at: null, deleted_at: null, ...p,
  });
  const photo = m(DEMO_P2, -26.85, { media: 'demo:2:Rooftop', media_kind: 'photo', media_w: 600, media_h: 800 });
  const messages = [
    ...(carbone ? [m(DEMO_P2, -30, { card_type: 'plan', card_id: carbone, system: 'date.invited' })] : []),
    m(DEMO_P1, -27, { body: 'Did you see the rooftop place on 3rd Ave?' }),
    m(DEMO_P2, -26.9, { body: 'The one with the string lights? Yes!!' }),
    photo,
    m(DEMO_P1, -26.5, { body: 'Saving it for Friday', reply_to: photo.id }),
    m(DEMO_P2, -26.4, { body: 'Deal 🔥' }),
    m(DEMO_P1, -3, { body: 'Groceries done, got the good coffee' }),
    m(DEMO_P2, -0.5, { body: 'Leaving work now' }),
    m(DEMO_P2, -0.2, { body: 'Want me to pick anything up?' }),
  ];
  return {
    messages,
    reactions: [{ id: uuid(), message_id: photo.id, user_id: DEMO_P1, crew_id, emoji: '❤️', created_at: iso(-26.6) }],
    reads: [
      { user_id: DEMO_P1, crew_id, last_read_at: iso(-0.4), active_until: null },
      { user_id: DEMO_P2, crew_id, last_read_at: iso(-2), active_until: null },
    ],
  };
}

function seed(): Db {
  const now = Date.now();
  const iso = (offsetH: number) => new Date(now + offsetH * 3600_000).toISOString();
  const day = (offsetD: number) => dayKey(now + offsetD * 86_400_000);
  const crew_id = 'demo-crew';
  const carbone = uuid();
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

  const finance = seedFinance(crew_id, now);
  const planner = seedPlanner(crew_id, now);
  const future = seedFuture(crew_id, now, finance.goals);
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
    ...finance,
    lists: planner.lists,
    tasks: [...planner.tasks, ...future.tasks],
    futures: future.futures,
    ...seedDecisions(crew_id, now),
    memories: seedMemories(crew_id, now, day(-612)),
    room: [
      { id: uuid(), crew_id, item_key: 'couch_thrift', bought_by: DEMO_P1, price: 600, placed: true, created_at: iso(-24 * 20) },
      { id: uuid(), crew_id, item_key: 'rug_neon', bought_by: DEMO_P2, price: 400, placed: true, created_at: iso(-24 * 12) },
      { id: uuid(), crew_id, item_key: 'plant_monstera', bought_by: DEMO_P2, price: 250, placed: true, created_at: iso(-24 * 5) },
    ],
    games: [],
    chat: seedChat(crew_id, now, carbone),
    // the feed starts with Aislinn's date invitation waiting for David, and the rug she bought, already seen
    activity: [
      { id: uuid(), crew_id, recipient: DEMO_P1, actor: DEMO_P2, kind: 'date.invited', category: 'plans', level: 'important', ref_table: 'events', ref_id: carbone, data: { title: 'Dinner at Carbone', day: day(2), at_time: '20:00' }, group_key: null, count: 1, created_at: iso(-30), updated_at: iso(-30), read_at: null },
      { id: uuid(), crew_id, recipient: DEMO_P1, actor: DEMO_P2, kind: 'safehouse.added', category: 'play', level: 'regular', ref_table: 'room_items', ref_id: null, data: { item: 'rug_neon' }, group_key: null, count: 1, created_at: iso(-24 * 12), updated_at: iso(-24 * 12), read_at: iso(-24 * 11) },
    ],
    events: [
      { id: carbone, crew_id, created_by: DEMO_P2, title: 'Dinner at Carbone', day: day(2), at_time: '20:00', yearly: false, place_id: null, note: 'Table for two, ask for the spicy rigatoni.', created_at: iso(-30), invitee: DEMO_P1, invite: 'pending' },
      { id: uuid(), crew_id, created_by: DEMO_P1, title: 'Knicks game', day: day(9), at_time: '19:30', yearly: false, place_id: null, note: '', created_at: iso(-50) },
      { id: uuid(), crew_id, created_by: DEMO_P1, title: 'Aislinn’s birthday', day: day(16 - 365 * 29), yearly: true, at_time: null, place_id: null, note: '', created_at: iso(-200) },
    ],
  };
}

/** The checks the server's table makes on a to-do (title, dates, repeats, list items). */
function checkTask(t: Pick<Task, 'title' | 'note' | 'list_id' | 'due_day' | 'at_time' | 'repeat' | 'remind'> & { mission_id?: string | null; goal_id?: string | null }) {
  const bad = !t.title.trim() || t.title.trim().length > 80 || t.note.length > 300
    || (t.at_time != null && (!t.due_day || !/^([01]\d|2[0-3]):[0-5]\d$/.test(t.at_time)))
    || (t.repeat !== 'none' && !t.due_day)
    || (t.list_id != null && (t.due_day != null || t.repeat !== 'none' || t.mission_id != null || t.remind || t.goal_id != null));
  if (bad) throw new Error('new row violates check constraint');
}

const revealed = (db: Db, decisionId: string) => ((db.decisions ?? []).find((d) => d.id === decisionId)?.answered.length ?? 0) >= 2;
const refused = (message: string) => Object.assign(new Error(message), { code: '42501' });

/** The checks the server's table makes on a memory; like it, trims the text and lists each photo once. */
function checkMemory<T extends Pick<Memory, 'title' | 'note' | 'day' | 'end_day' | 'kind' | 'photos' | 'place_name' | 'lat' | 'lng'>>(m: T): T {
  const photos = [...new Set(m.photos)];
  if (!m.title.trim() || m.title.trim().length > 80 || m.note.length > 1000 || m.place_name.trim().length > 120 || !/^\d{4}-\d{2}-\d{2}$/.test(m.day)
      || (m.end_day != null && m.end_day < m.day) || !MEMORY_KINDS.includes(m.kind) || photos.length > MAX_MEMORY_PHOTOS || (m.lat == null) !== (m.lng == null)) {
    throw new Error('new row violates check constraint');
  }
  if (photos.some((p) => !/^(demo|local):/.test(p))) throw refused("That photo isn't one of yours");
  return { ...m, title: m.title.trim(), place_name: m.place_name.trim(), photos };
}

/** The checks the server's table makes on a goal together. */
function checkFuture(f: Pick<FutureGoal, 'title' | 'note' | 'icon'>) {
  if (!f.title.trim() || f.title.trim().length > 60 || f.note.length > 500 || !/^[a-z-]{1,20}$/.test(f.icon)) throw new Error('new row violates check constraint');
}
/** The money part must be a shared savings goal, used by no other goal. */
function checkFutureSaving(db: Db, savingId: string | null, self: string | null) {
  if (!savingId) return;
  if (!(db.goals ?? []).some((g) => g.id === savingId && g.owner == null)) throw Object.assign(new Error('Pick one of your shared savings goals'), { code: '42501' });
  if ((db.futures ?? []).some((g) => g.id !== self && g.savings_goal_id === savingId)) throw new Error('duplicate key value violates unique constraint');
}

export function createDemoBackend(): Backend {
  const channel = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('vv-demo') : null;
  const listeners = new Set<() => void>();
  const authListeners = new Set<(s: { userId: string; email: string } | null) => void>();

  const read = (): Db => {
    const raw = localStorage.getItem(DB_KEY);
    if (raw) {
      const db = JSON.parse(raw) as Db;
      // a demo started before Finance 2.0 gets its budgets, bills and goals once
      if (!db.recurring) {
        Object.assign(db, seedFinance(db.crew.id, Date.now()));
        localStorage.setItem(DB_KEY, JSON.stringify(db));
      }
      // and one started before the planner gets its to-dos and lists once
      if (!db.tasks) {
        Object.assign(db, seedPlanner(db.crew.id, Date.now()));
        localStorage.setItem(DB_KEY, JSON.stringify(db));
      }
      // and one started before the Decision Center gets two decisions once
      if (!db.decisions) {
        Object.assign(db, seedDecisions(db.crew.id, Date.now()));
        localStorage.setItem(DB_KEY, JSON.stringify(db));
      }
      // and one started before Memories gets a few once
      if (!db.memories) {
        db.memories = seedMemories(db.crew.id, Date.now(), db.crew.started_on ?? dayKey(Date.now() - 400 * 86_400_000));
        localStorage.setItem(DB_KEY, JSON.stringify(db));
      }
      // and one started before the chat gets the short conversation once
      if (!db.chat) {
        db.chat = seedChat(db.crew.id, Date.now(), db.events?.find((e) => e.title === 'Dinner at Carbone' && e.invite === 'pending')?.id);
        localStorage.setItem(DB_KEY, JSON.stringify(db));
      }
      // and one started before Future Together gets two goals once
      if (!db.futures) {
        const f = seedFuture(db.crew.id, Date.now(), db.goals ?? []);
        db.futures = f.futures;
        db.tasks = [...(db.tasks ?? []), ...f.tasks];
        localStorage.setItem(DB_KEY, JSON.stringify(db));
      }
      return db;
    }
    const db = seed();
    localStorage.setItem(DB_KEY, JSON.stringify(db));
    return db;
  };
  const write = (fn: (db: Db) => void) => {
    const db = read();
    const before = structuredClone(db);
    fn(db);
    feed(before, db);
    localStorage.setItem(DB_KEY, JSON.stringify(db));
    channel?.postMessage('changed');
    listeners.forEach((l) => l());
  };
  channel?.addEventListener('message', () => listeners.forEach((l) => l()));
  window.addEventListener('storage', (e) => {
    if (e.key === DB_KEY) listeners.forEach((l) => l());
  });

  const me = () => sessionStorage.getItem(PLAYER_KEY) ?? DEMO_P1;
  // Like the database triggers: each change to a shared table may leave a line in the partner's feed.
  const feed = (before: Db, after: Db) => {
    const now = new Date();
    for (const [rows, table] of FEED_TABLES) {
      const was = new Map(((rows(before) ?? []) as { id: string }[]).map((r) => [r.id, r]));
      const is = new Map(((rows(after) ?? []) as { id: string }[]).map((r) => [r.id, r]));
      const changes: [Record<string, unknown> | null, Record<string, unknown> | null][] = [];
      for (const [id, row] of is) {
        const old = was.get(id);
        if (!old) changes.push([null, row as never]);
        else if (JSON.stringify(old) !== JSON.stringify(row)) changes.push([old as never, row as never]);
      }
      for (const [id, row] of was) if (!is.has(id)) changes.push([row as never, null]);
      for (const [b, a] of changes) {
        const moveGoal = table === 'goal_moves' ? after.goals?.find((g) => g.id === (a ?? b)?.goal_id) : undefined;
        const msg = table === 'chat_reactions' ? after.chat?.messages.find((x) => x.id === (a ?? b)?.message_id) : undefined;
        const lines = activityFromChange(table, b, a, {
          crew: after.crew, profiles: after.profiles, actor: me(), now,
          savings: before.savings, goal: moveGoal ? { id: moveGoal.id, owner: moveGoal.owner, title: moveGoal.title } : undefined,
          message: msg ? { id: msg.id, sender: msg.sender, body: msg.body } : undefined,
        });
        for (const l of lines) after.activity = addActivity(after.activity ?? [], l, now, uuid());
      }
    }
    if (after.activity && after.activity.length > 400) after.activity = after.activity.slice(0, 400);
  };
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
  const chatOf = (db: Db): DemoChat => (db.chat ??= { messages: [], reactions: [], reads: [] });
  /** What the server's triggers write when a date is asked or answered (as chat_from_invite does). */
  const inviteMessage = (db: Db, p: Partial<ChatMessage> & Pick<ChatMessage, 'sender' | 'card_id' | 'system'>) => {
    chatOf(db).messages.push({
      id: uuid(), crew_id: db.crew.id, body: '', media: null, media_kind: null, media_w: null, media_h: null, reply_to: null,
      card_type: 'plan', client_id: null, created_at: nowIso(), edited_at: null, deleted_at: null, ...p,
    });
  };
  const typing = typeof BroadcastChannel !== 'undefined' ? new BroadcastChannel('vv-demo-typing') : null;

  return {
    mode: 'demo',
    v: createVDemo({ me, crewId: () => read().crew?.id ?? null, members: () => read().profiles.filter((p) => p.crew_id === read().crew?.id).map((p) => p.id) }),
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
    async resetPassword() {},
    async updatePassword() {},
    async leaveCrew() { await this.signOut(); }, // the demo couple lives only in this browser
    async setAfterBreakup(rule) {
      // the demo partner is played on this phone too: a change applies at once
      write((db) => Object.assign(db.crew, { after_breakup: rule, after_breakup_proposal: null, after_breakup_by: null }));
    },
    async sendFeedback() {},
    async markSeen() {},
    async joinCrew() {},
    async load() {
      // like the server: the chat is loaded on its own, page by page
      const { chat: _chat, ...db } = structuredClone(read());
      return {
        ...db, places: db.places ?? [], gifts: db.gifts ?? [], savings: db.savings ?? [], room: db.room ?? [], games: db.games ?? [], events: db.events ?? [],
        categories: db.categories ?? [], budgets: db.budgets ?? [], recurring: db.recurring ?? [], goals: db.goals ?? [], goalMoves: db.goalMoves ?? [],
        // like the server: your partner's "only me" money never reaches you
        money: (db.money ?? []).filter((e) => !e.private || e.user_id === me()),
        // like the server: your own answers, your partner's only once you have both answered
        decisionAnswers: (db.decisionAnswers ?? []).filter((a) => a.user_id === me() || revealed(db, a.decision_id)),
        activity: (db.activity ?? []).filter((a) => a.recipient === me()).slice(0, 200),
      };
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
    async deleteMission(id) {
      write((db) => {
        db.missions = db.missions.filter((m) => m.id !== id);
        for (const t of db.tasks ?? []) if (t.mission_id === id) t.mission_id = null;
      });
    },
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
      checkPrivate(e);
      write((db) => { db.money ??= []; db.money.push({ ...e, id: uuid(), crew_id: db.crew.id, user_id: me(), created_at: nowIso() }); });
    },
    async updateMoney(id, patch) {
      write((db) => {
        const x = db.money?.find((e) => e.id === id && e.user_id === me());
        if (x) { checkPrivate({ ...x, ...patch }); Object.assign(x, patch); }
      });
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
      write((db) => {
        // like the server: only the partner can be invited, and a new invitation is always waiting for an answer
        const invitee = e.invitee && e.invitee !== me() && db.profiles.some((p) => p.id === e.invitee) ? e.invitee : null;
        (db.events ??= []).push({ ...e, invitee, invite: invitee ? 'pending' : null, invite_note: '', answered_at: null, id, crew_id: db.crew.id, created_by: me(), created_at: nowIso() });
        if (invitee) inviteMessage(db, { sender: me(), card_id: id, system: 'date.invited' });
      });
      return id;
    },
    async updateEvent(id, patch) {
      const { invitee: _i, ...rest } = patch;
      write((db) => { const x = db.events?.find((v) => v.id === id); if (x) Object.assign(x, rest); });
    },
    async answerInvite(id, yes, note) {
      write((db) => {
        const x = db.events?.find((v) => v.id === id);
        if (!x || x.invite !== 'pending' || x.invitee !== me()) throw new Error('Only the invited partner answers, once');
        Object.assign(x, { invite: yes ? 'yes' : 'no', invite_note: (note ?? '').slice(0, 140), answered_at: nowIso() });
        const asked = [...chatOf(db).messages].reverse().find((m) => m.card_id === id && m.system === 'date.invited');
        inviteMessage(db, { sender: me(), card_id: id, system: yes ? 'date.yes' : 'date.no', body: x.invite_note ?? '', reply_to: asked?.id ?? null });
      });
    },
    async cancelInvite(id) {
      write((db) => {
        const x = db.events?.find((v) => v.id === id);
        if (!x || x.invite !== 'pending' || x.created_by !== me()) throw new Error('Only the invited partner answers, once');
        Object.assign(x, { invite: null, invitee: null });
      });
    },
    async chatPage(before, limit = 50) {
      const c = chatOf(read());
      const older = c.messages
        .filter((m) => !before || Date.parse(m.created_at) < Date.parse(before))
        .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
      const messages = structuredClone(older.slice(-limit));
      const ids = new Set(messages.map((m) => m.id));
      return { messages, reactions: structuredClone(c.reactions.filter((r) => ids.has(r.message_id))), reads: structuredClone(c.reads) };
    },
    async sendChat(m) {
      let out: ChatMessage | null = null;
      write((db) => {
        const c = chatOf(db);
        // the same message sent again (no answer the first time) lands once
        const had = c.messages.find((x) => x.sender === me() && x.client_id === m.client_id);
        if (had) { out = had; return; }
        const body = m.body ?? '';
        if (body.length > CHAT_MAX) throw new Error('Message is empty');
        if (!body.trim() && !m.media && !m.card_type) throw new Error('Message is empty');
        if (m.reply_to && !c.messages.some((x) => x.id === m.reply_to)) throw refused('Not your couple’s message');
        if (m.card_type && (!m.card_id || !cardTarget(m.card_type, m.card_id, db))) throw refused('That can’t be shared');
        const row: ChatMessage = {
          id: uuid(), crew_id: db.crew.id, sender: me(), body, media: m.media ?? null, media_kind: m.media_kind ?? null,
          media_w: m.media_w ?? null, media_h: m.media_h ?? null, reply_to: m.reply_to ?? null, card_type: m.card_type ?? null,
          card_id: m.card_id ?? null, system: null, client_id: m.client_id, created_at: nowIso(), edited_at: null, deleted_at: null,
        };
        c.messages.push(row);
        out = row;
      });
      return structuredClone(out as unknown as ChatMessage);
    },
    async editChat(id, body) {
      write((db) => {
        const m = chatOf(db).messages.find((x) => x.id === id);
        if (!m || m.sender !== me() || m.deleted_at) throw refused('Only your own messages change');
        if (body.length > CHAT_MAX) throw new Error('Message is empty');
        if (!body.trim() && !m.media && !m.card_type) throw new Error('Message is empty');
        if (m.body !== body) Object.assign(m, { body, edited_at: nowIso() });
      });
    },
    async deleteChat(id) {
      write((db) => {
        const m = chatOf(db).messages.find((x) => x.id === id);
        if (!m || m.sender !== me()) throw refused('Only your own messages change');
        if (m.media?.startsWith('local:')) localStorage.removeItem('vv-photo-' + m.media);
        Object.assign(m, { body: '', media: null, media_kind: null, media_w: null, media_h: null, card_type: null, card_id: null, deleted_at: m.deleted_at ?? nowIso() });
      });
    },
    async reactChat(id, emoji) {
      write((db) => {
        const c = chatOf(db);
        const m = c.messages.find((x) => x.id === id);
        if (!m || m.deleted_at) throw refused('Not your couple’s message');
        const mine = c.reactions.find((r) => r.message_id === id && r.user_id === me());
        if (!emoji) { c.reactions = c.reactions.filter((r) => r !== mine); return; }
        if (!(REACTIONS as readonly string[]).includes(emoji)) throw refused('Not your couple’s message');
        if (mine) mine.emoji = emoji;
        else c.reactions.push({ id: uuid(), message_id: id, user_id: me(), crew_id: db.crew.id, emoji, created_at: nowIso() });
      });
    },
    async markChatRead(at) {
      write((db) => {
        const c = chatOf(db);
        const t = new Date(Math.min(Date.parse(at) || Date.now(), Date.now())).toISOString();
        const r = c.reads.find((x) => x.user_id === me());
        if (!r) c.reads.push({ user_id: me(), crew_id: db.crew.id, last_read_at: t, active_until: null });
        else if (Date.parse(t) > Date.parse(r.last_read_at)) r.last_read_at = t;
        for (const a of db.activity ?? []) if (a.recipient === me() && a.category === 'chat' && !a.read_at && Date.parse(a.created_at) <= Date.parse(t) + 1000) a.read_at = nowIso();
      });
    },
    async chatActive() {
      write((db) => {
        const c = chatOf(db);
        const until = new Date(Date.now() + 45_000).toISOString();
        const r = c.reads.find((x) => x.user_id === me());
        if (r) r.active_until = until;
        else c.reads.push({ user_id: me(), crew_id: db.crew.id, last_read_at: new Date(0).toISOString(), active_until: until });
      });
    },
    async chatUnread() {
      const c = chatOf(read());
      return chatUnreadCount(c.messages, me(), c.reads.find((r) => r.user_id === me())?.last_read_at ?? new Date(0).toISOString());
    },
    async searchChat(q) {
      const needle = q.trim().toLowerCase();
      if (!needle || needle.length > 100) return [];
      return structuredClone(chatOf(read()).messages
        .filter((m) => !m.deleted_at && m.body.toLowerCase().includes(needle))
        .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
        .slice(0, 50));
    },
    async uploadChatMedia(blob) {
      return this.uploadPhoto(blob);
    },
    subscribeChat(_cid, on) {
      const change = () => on({ type: 'change' });
      listeners.add(change);
      const heard = (e: MessageEvent) => { const user = (e.data as { user?: string })?.user; if (user && user !== me()) on({ type: 'typing', user }); };
      typing?.addEventListener('message', heard);
      return {
        typing() { typing?.postMessage({ user: me() }); },
        off() { listeners.delete(change); typing?.removeEventListener('message', heard); },
      };
    },
    async markActivityRead(ids) {
      const at = nowIso();
      write((db) => { for (const a of db.activity ?? []) if (a.recipient === me() && !a.read_at && (ids === 'all' || ids.includes(a.id))) a.read_at = at; });
    },
    async getNotificationPrefs() { return { ...DEFAULT_PREFS, ...(read().prefs?.[me()] ?? {}) }; },
    async saveNotificationPrefs(p) { write((db) => { (db.prefs ??= {})[me()] = { ...p }; }); },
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

    async addCategory(c) {
      const id = uuid();
      const taken = (read().categories ?? []).some((x) => x.kind === c.kind && !x.archived && x.label.trim().toLowerCase() === c.label.trim().toLowerCase());
      if (taken) throw Object.assign(new Error('duplicate key value'), { code: '23505' });
      write((db) => { (db.categories ??= []).push({ ...c, id, crew_id: db.crew.id, user_id: me(), archived: false, created_at: nowIso() }); });
      return id;
    },
    async updateCategory(id, patch) { write((db) => { const x = db.categories?.find((c) => c.id === id); if (x) Object.assign(x, patch); }); },
    async setBudget(b) {
      if (b.owner && b.owner !== me()) throw new Error('new row violates row-level security policy');
      write((db) => {
        db.budgets ??= [];
        const x = db.budgets.find((y) => y.owner === b.owner && y.category === b.category);
        if (x) { x.amount = b.amount; x.updated_at = nowIso(); }
        else db.budgets.push({ ...b, id: uuid(), crew_id: db.crew.id, user_id: me(), created_at: nowIso(), updated_at: nowIso() });
      });
    },
    async deleteBudget(id) { write((db) => { db.budgets = (db.budgets ?? []).filter((x) => x.id !== id || (x.owner != null && x.owner !== me())); }); },
    async addRecurring(r) {
      if (r.owner && r.owner !== me()) throw new Error('new row violates row-level security policy');
      const id = uuid();
      write((db) => { (db.recurring ??= []).push({ ...r, id, crew_id: db.crew.id, user_id: me(), paid_through: null, created_at: nowIso(), updated_at: nowIso() }); });
      return id;
    },
    async updateRecurring(id, patch) {
      write((db) => {
        const x = db.recurring?.find((r) => r.id === id && (r.owner == null || r.owner === me()));
        if (!x) return;
        const moved = (patch.first_due && patch.first_due !== x.first_due) || (patch.cadence && patch.cadence !== x.cadence);
        Object.assign(x, patch, { updated_at: nowIso() });
        // as the server: a moved schedule starts again from its new date, paid due dates stay settled
        if (moved) {
          const paid = (db.money ?? []).filter((e) => e.recurring_id === id && e.due_day).map((e) => e.due_day as string).sort().at(-1);
          const before = addDays(x.first_due, -1);
          x.paid_through = paid && paid > before ? paid : before;
        }
      });
    },
    async deleteRecurring(id) {
      write((db) => {
        db.recurring = (db.recurring ?? []).filter((r) => r.id !== id || (r.owner != null && r.owner !== me()));
        for (const e of db.money ?? []) if (e.recurring_id === id) e.recurring_id = null;
      });
    },
    async settleRecurring(id, due, amount, paidOn, note = '') {
      const r = (read().recurring ?? []).find((x) => x.id === id);
      if (!r || (r.owner != null && r.owner !== me())) throw Object.assign(new Error('Bill not found'), { code: '42501' });
      if (nextDue(r) !== due) throw Object.assign(new Error('This one is already settled, or an earlier date comes first'), { code: 'P0001' });
      write((db) => {
        const x = db.recurring!.find((y) => y.id === id)!;
        if (amount != null) {
          db.money.push({
            id: uuid(), crew_id: db.crew.id, user_id: me(), day: paidOn, kind: x.kind, amount: Math.round(amount * 100) / 100,
            category: x.category, note: (note.trim() || x.name).slice(0, 60), created_at: nowIso(),
            scope: x.owner == null ? 'shared' : 'personal', recurring_id: x.id, due_day: due,
          });
        }
        x.paid_through = due;
        x.updated_at = nowIso();
      });
    },
    async addGoal(g) {
      if (g.owner && g.owner !== me()) throw new Error('new row violates row-level security policy');
      const id = uuid();
      write((db) => { (db.goals ??= []).push({ ...g, id, crew_id: db.crew.id, user_id: me(), done_at: null, created_at: nowIso(), updated_at: nowIso() }); });
      return id;
    },
    async updateGoal(id, patch) {
      write((db) => { const x = db.goals?.find((g) => g.id === id && (g.owner == null || g.owner === me())); if (x) Object.assign(x, patch, { updated_at: nowIso() }); });
    },
    async deleteGoal(id) {
      write((db) => {
        const keep = (db.goals ?? []).filter((g) => g.id !== id || (g.owner != null && g.owner !== me()));
        if (keep.length !== (db.goals ?? []).length) db.goalMoves = (db.goalMoves ?? []).filter((m) => m.goal_id !== id);
        if (keep.length !== (db.goals ?? []).length) for (const f of db.futures ?? []) if (f.savings_goal_id === id) f.savings_goal_id = null;
        db.goals = keep;
      });
    },
    async addGoalMove(m) {
      const g = (read().goals ?? []).find((x) => x.id === m.goal_id);
      if (!g || (g.owner != null && g.owner !== me())) throw new Error('new row violates row-level security policy');
      write((db) => { (db.goalMoves ??= []).push({ ...m, id: uuid(), crew_id: db.crew.id, user_id: me(), created_at: nowIso() }); });
    },
    async addTask(t) {
      checkTask(t);
      const id = uuid();
      write((db) => {
        if (t.list_id && !(db.lists ?? []).some((l) => l.id === t.list_id)) throw Object.assign(new Error('List not found'), { code: '42501' });
        if (t.goal_id && !(db.futures ?? []).some((g) => g.id === t.goal_id)) throw Object.assign(new Error('Goal not found'), { code: '42501' });
        (db.tasks ??= []).push({
          ...t, goal_id: t.goal_id ?? null, title: t.title.trim(), id, crew_id: db.crew.id, created_by: me(), repeat_anchor: t.repeat === 'none' ? null : t.due_day,
          done_at: null, done_by: null, last_done_on: null, last_done_by: null, mission_id: null, created_at: nowIso(), updated_at: nowIso(),
        });
      });
      return id;
    },
    async updateTask(id, patch) {
      write((db) => {
        const x = db.tasks?.find((t) => t.id === id);
        if (!x) return;
        const next = { ...x, ...patch };
        checkTask(next);
        if (patch.goal_id && patch.goal_id !== x.goal_id && !(db.futures ?? []).some((g) => g.id === patch.goal_id)) throw Object.assign(new Error('Goal not found'), { code: '42501' });
        if (patch.mission_id && patch.mission_id !== x.mission_id) {
          if (!db.missions.some((m) => m.id === patch.mission_id)) throw Object.assign(new Error('Mission not found'), { code: '42501' });
          if (db.tasks!.some((t) => t.id !== id && t.mission_id === patch.mission_id)) throw new Error('duplicate key value violates unique constraint');
        }
        if (next.repeat !== 'none' && next.done_at) throw new Error('new row violates check constraint');
        if (next.repeat === 'none') next.repeat_anchor = null;
        else if (!x.repeat_anchor || next.due_day !== x.due_day || next.repeat !== x.repeat) next.repeat_anchor = next.due_day;
        if (next.done_at && !x.done_at) { next.done_at = nowIso(); next.done_by = me(); }
        else if (!next.done_at) next.done_by = null;
        else { next.done_at = x.done_at; next.done_by = x.done_by; }
        Object.assign(x, next, { updated_at: nowIso() });
      });
    },
    async deleteTasks(ids) {
      write((db) => { db.tasks = (db.tasks ?? []).filter((t) => !ids.includes(t.id)); });
    },
    async completeTask(id, expect, onDay) {
      const t = (read().tasks ?? []).find((x) => x.id === id);
      if (!t) throw Object.assign(new Error('To-do not found'), { code: '42501' });
      if (t.repeat === 'none' || t.due_day !== expect) throw Object.assign(new Error('Already ticked off on the other phone'), { code: 'P0001' });
      const next = nextDueAfter(t, onDay);
      write((db) => {
        const x = db.tasks!.find((y) => y.id === id)!;
        Object.assign(x, { due_day: next, last_done_on: onDay, last_done_by: me(), updated_at: nowIso() });
      });
      return next;
    },
    async addList(l) {
      if (!l.title.trim() || l.title.trim().length > 40) throw new Error('new row violates check constraint');
      const id = uuid();
      write((db) => { (db.lists ??= []).push({ ...l, title: l.title.trim(), id, crew_id: db.crew.id, created_by: me(), archived: false, created_at: nowIso(), updated_at: nowIso() }); });
      return id;
    },
    async updateList(id, patch) {
      write((db) => { const x = db.lists?.find((l) => l.id === id); if (x) Object.assign(x, patch, { updated_at: nowIso() }); });
    },
    async deleteList(id) {
      write((db) => {
        db.lists = (db.lists ?? []).filter((l) => l.id !== id);
        db.tasks = (db.tasks ?? []).filter((t) => t.list_id !== id);
      });
    },
    async addFuture(f) {
      checkFuture(f);
      const id = uuid();
      write((db) => {
        checkFutureSaving(db, f.savings_goal_id, null);
        (db.futures ??= []).push({ ...f, title: f.title.trim(), id, crew_id: db.crew.id, created_by: me(), done_at: null, created_at: nowIso(), updated_at: nowIso() });
      });
      return id;
    },
    async updateFuture(id, patch) {
      write((db) => {
        const x = db.futures?.find((g) => g.id === id);
        if (!x) return;
        const next = { ...x, ...patch };
        checkFuture(next);
        if (next.savings_goal_id !== x.savings_goal_id) checkFutureSaving(db, next.savings_goal_id, id);
        Object.assign(x, next, { title: next.title.trim(), updated_at: nowIso() });
      });
    },
    async addDecision(d) {
      if (!d.title.trim() || d.title.trim().length > 80 || d.note.length > 1000) throw new Error('new row violates check constraint');
      const id = uuid();
      write((db) => {
        (db.decisions ??= []).push({ ...d, title: d.title.trim(), id, crew_id: db.crew.id, created_by: me(), answered: [], final_option_id: null,
          final_note: '', decided_at: null, decided_by: null, created_at: nowIso(), updated_at: nowIso() });
      });
      return id;
    },
    async updateDecision(id, patch) {
      write((db) => {
        const x = db.decisions?.find((d) => d.id === id);
        if (!x) return;
        const next = { ...x, ...patch };
        if (!next.title.trim() || next.title.trim().length > 80 || next.note.length > 1000 || next.final_note.length > 500) throw new Error('new row violates check constraint');
        if (next.final_option_id && next.final_option_id !== x.final_option_id
            && !(db.decisionOptions ?? []).some((o) => o.id === next.final_option_id && o.decision_id === id)) throw refused('Option not found');
        if (next.decided_at && !x.decided_at) { next.decided_at = nowIso(); next.decided_by = me(); }
        else if (!next.decided_at) next.decided_by = null;
        else { next.decided_at = x.decided_at; next.decided_by = x.decided_by; }
        Object.assign(x, next, { title: next.title.trim(), answered: x.answered, updated_at: nowIso() });
      });
    },
    async deleteDecision(id) {
      write((db) => {
        db.decisions = (db.decisions ?? []).filter((d) => d.id !== id);
        db.decisionOptions = (db.decisionOptions ?? []).filter((o) => o.decision_id !== id);
        db.decisionAnswers = (db.decisionAnswers ?? []).filter((a) => a.decision_id !== id);
      });
    },
    async addDecisionOption(o) {
      if (!o.title.trim() || o.title.trim().length > 80 || o.note.length > 500 || (o.cost != null && (o.cost < 0 || o.cost >= 1e10))) throw new Error('new row violates check constraint');
      const id = uuid();
      write((db) => {
        if (!(db.decisions ?? []).some((d) => d.id === o.decision_id)) throw refused('Decision not found');
        (db.decisionOptions ??= []).push({ ...o, title: o.title.trim(), id, crew_id: db.crew.id, created_by: me(), created_at: nowIso(), updated_at: nowIso() });
      });
      return id;
    },
    async updateDecisionOption(id, patch) {
      write((db) => {
        const x = db.decisionOptions?.find((o) => o.id === id);
        if (!x) return;
        const next = { ...x, ...patch };
        if (!next.title.trim() || next.title.trim().length > 80 || next.note.length > 500 || (next.cost != null && (next.cost < 0 || next.cost >= 1e10))) throw new Error('new row violates check constraint');
        Object.assign(x, next, { title: next.title.trim(), updated_at: nowIso() });
      });
    },
    async deleteDecisionOption(id) {
      write((db) => {
        db.decisionOptions = (db.decisionOptions ?? []).filter((o) => o.id !== id);
        for (const d of db.decisions ?? []) if (d.final_option_id === id) d.final_option_id = null;
      });
    },
    async saveDecisionAnswer(decisionId, a, sent) {
      if ([a.priorities, a.concerns, a.compromise].some((t) => t.length > 500) || (a.max_cost != null && (a.max_cost < 0 || a.max_cost >= 1e10))) throw new Error('new row violates check constraint');
      if (Object.values(a.scores).some((v) => !Number.isInteger(v) || v < 1 || v > 5)) throw Object.assign(new Error('Rate each option from 1 to 5'), { code: '23514' });
      write((db) => {
        const d = (db.decisions ?? []).find((x) => x.id === decisionId);
        if (!d) throw refused('Decision not found');
        const answers = (db.decisionAnswers ??= []);
        const mine = answers.find((x) => x.decision_id === decisionId && x.user_id === me());
        if (mine?.submitted_at && revealed(db, decisionId)) throw refused('Both answers are in, so they stay as they are');
        const ids = new Set((db.decisionOptions ?? []).filter((o) => o.decision_id === decisionId).map((o) => o.id));
        const scores = Object.fromEntries(Object.entries(a.scores).filter(([k]) => ids.has(k)));
        const submitted_at = sent ? mine?.submitted_at ?? nowIso() : null;
        if (mine) Object.assign(mine, a, { scores, submitted_at, updated_at: nowIso() });
        else answers.push({ ...a, scores, submitted_at, id: uuid(), crew_id: db.crew.id, decision_id: decisionId, user_id: me(), created_at: nowIso(), updated_at: nowIso() });
        d.answered = answers.filter((x) => x.decision_id === decisionId && x.submitted_at).map((x) => x.user_id).sort();
        d.updated_at = nowIso();
      });
    },
    async addMemory(m) {
      const id = uuid();
      write((db) => { (db.memories ??= []).push({ ...checkMemory(m), id, crew_id: db.crew.id, created_by: me(), created_at: nowIso(), updated_at: nowIso() }); });
      return id;
    },
    async updateMemory(id, patch) {
      write((db) => {
        const x = db.memories?.find((m) => m.id === id);
        if (x) Object.assign(x, checkMemory({ ...x, ...patch }), { updated_at: nowIso() });
      });
    },
    async deleteMemory(id) { write((db) => { db.memories = (db.memories ?? []).filter((m) => m.id !== id); }); },
    async deleteFuture(id) {
      write((db) => {
        db.futures = (db.futures ?? []).filter((g) => g.id !== id);
        for (const t of db.tasks ?? []) if (t.goal_id === id) t.goal_id = null;
      });
    },
    async deleteGoalMove(id) { write((db) => { db.goalMoves = (db.goalMoves ?? []).filter((x) => x.id !== id || x.user_id !== me()); }); },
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
