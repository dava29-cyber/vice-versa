import type { GameMatch } from '../arcade/types';
export type Category = 'errand' | 'romance' | 'date' | 'adventure' | 'challenge' | 'heist';

export type MissionStatus =
  | 'offered'
  | 'active'
  | 'review'
  | 'completed'
  | 'declined'
  | 'failed'
  | 'cancelled';

export interface Objective {
  id: string;
  text: string;
  done: boolean;
}

export interface Crew {
  id: string;
  name: string;
  invite_code: string;
  started_on: string | null; // YYYY-MM-DD, the day you got together
  monthly_goal: number | null; // real-money savings goal per month
  savings_goal: number | null; // total savings target, e.g. 20000
  savings_goal_label: string; // what it is for, e.g. "Japan trip"
  /** How the couple lives: apart, together, or both. Null until someone picks. Older data may lack it. */
  mode?: RelationshipMode | null;
  /** Memories: the photo in the Safehouse frame (a path in the couple's photo folder); null: the latest one */
  frame_photo?: string | null;
  /** When the second person came; null while one of you waits. Older data may lack it. */
  paired_at?: string | null;
  /** Someone left this city: it takes no one new. */
  legacy_invite_locked?: boolean;
  left_at?: string | null;
  /** If one of us leaves: 'stays' = what we shared stays with the one who stays; 'leaves' = each takes their own. */
  after_breakup?: BreakupRule;
  /** A change one of us proposed, waiting for the other to agree. */
  after_breakup_proposal?: BreakupRule | null;
  after_breakup_by?: string | null;
  created_at: string;
}

export type BreakupRule = 'stays' | 'leaves';

export interface Profile {
  id: string;
  crew_id: string | null;
  name: string;
  title: string;
  color: string;
  avatar_path: string | null;
  share_location: boolean;
  lat: number | null;
  lng: number | null;
  location_at: string | null;
  /** App language code (en, uk, ru). Older demo data may lack it: treat missing as 'en'. */
  locale: string;
  /** How precisely this person shares where they are. Older data lacks it: read it through levelOf(). */
  location_level?: LocationLevel;
  /** Picked by hand (shown to the partner); '' when not set. */
  city?: string;
  city_lat?: number | null;
  city_lng?: number | null;
  /** IANA zone of this person's phone, e.g. Europe/Kyiv. Reminders follow it. */
  time_zone?: string | null;
  /** false until the person has picked how to share where they are (the app asks once). Missing in older data: treat as picked. */
  location_chosen?: boolean;
  created_at: string;
}

/** city: nothing from GPS leaves the phone · approx: a ~2 km grid · precise: the exact last point. */
export type LocationLevel = 'city' | 'approx' | 'precise';
export const LOCATION_LEVELS: LocationLevel[] = ['city', 'approx', 'precise'];
export type RelationshipMode = 'long_distance' | 'together' | 'hybrid';
export const RELATIONSHIP_MODES: RelationshipMode[] = ['long_distance', 'together', 'hybrid'];

export interface Mission {
  id: string;
  crew_id: string;
  created_by: string;
  /** null = co-op mission for both players */
  assignee: string | null;
  category: Category;
  title: string;
  briefing: string;
  difficulty: number; // 1..5
  xp_reward: number;
  cash_reward: number;
  reward_text: string;
  objectives: Objective[];
  lat: number | null;
  lng: number | null;
  place_name: string;
  radius_m: number;
  deadline: string | null;
  is_secret: boolean;
  unlock_at: string | null;
  unlocked_at: string | null;
  requires_proof: boolean;
  status: MissionStatus;
  proof_path: string | null;
  proof_note: string;
  submitted_by: string | null;
  accepted_at: string | null;
  submitted_at: string | null;
  completed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface ShopItem {
  id: string;
  crew_id: string;
  owner: string; // the player who offers (and delivers) this reward
  title: string;
  description: string;
  price: number;
  icon: string;
  created_at: string;
}

export interface Purchase {
  id: string;
  crew_id: string;
  item_id: string | null;
  buyer: string;
  seller: string;
  title: string;
  price: number;
  status: 'owned' | 'redeemed';
  created_at: string;
  redeemed_at: string | null;
}

export interface DailyCompletion {
  id: string;
  crew_id: string;
  user_id: string;
  day: string; // YYYY-MM-DD
  challenge_key: string;
  xp: number;
  cash: number;
  proof_path: string | null;
  created_at: string;
}

export type MoneyKind = 'made' | 'spent';

/** Real-life money, logged by hand. */
export interface MoneyEntry {
  id: string;
  crew_id: string;
  user_id: string;
  day: string; // YYYY-MM-DD
  kind: MoneyKind;
  amount: number;
  category: string;
  note: string;
  created_at: string;
  /** Whose money: your own, or the couple's shared money. Missing before Finance 2.0: personal. */
  scope?: MoneyScope;
  /** "Only me": a personal entry the partner's app never receives (the server's row rule). */
  private?: boolean;
  /** Set when the entry settled a bill or an income: which one, and which due date. */
  recurring_id?: string | null;
  due_day?: string | null;
}

export type MoneyScope = 'personal' | 'shared';

/** A category the couple made up. Never deleted, only archived, so old entries keep their name. */
export interface MoneyCategoryRow {
  id: string;
  crew_id: string;
  user_id: string;
  kind: MoneyKind;
  label: string;
  icon: string;
  archived: boolean;
  created_at: string;
}

/** A monthly limit. owner null = shared money; category null = everything. */
export interface Budget {
  id: string;
  crew_id: string;
  user_id: string;
  owner: string | null;
  category: string | null;
  amount: number;
  created_at: string;
  updated_at: string;
}

export type Cadence = 'weekly' | 'monthly' | 'yearly';
export const CADENCES: Cadence[] = ['weekly', 'monthly', 'yearly'];

/** A bill (spent) or an expected income (made) that repeats. `amount` is an estimate; settling logs the real one. */
export interface Recurring {
  id: string;
  crew_id: string;
  user_id: string;
  owner: string | null;
  kind: MoneyKind;
  name: string;
  amount: number;
  category: string;
  cadence: Cadence;
  first_due: string; // YYYY-MM-DD
  end_day: string | null;
  /** The last due date settled (paid or skipped). */
  paid_through: string | null;
  remind: boolean;
  created_at: string;
  updated_at: string;
}

/** set_aside: its own "put aside" log; total: all savings; account: the joint account (shared goal) or the owner's. */
export type GoalTracks = 'set_aside' | 'total' | 'account';
export const GOAL_TRACKS: GoalTracks[] = ['set_aside', 'total', 'account'];

export interface SavingsGoal {
  id: string;
  crew_id: string;
  user_id: string;
  owner: string | null;
  title: string;
  target: number;
  target_day: string | null;
  tracks: GoalTracks;
  note: string;
  done_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface GoalMove {
  id: string;
  crew_id: string;
  goal_id: string;
  user_id: string;
  day: string;
  amount: number;
  note: string;
  created_at: string;
}

export type PlaceKind = 'home' | 'work' | 'gym' | 'hobby' | 'food' | 'other';

/** A place one of you goes regularly, shown on the map. */
export interface Place {
  id: string;
  crew_id: string;
  user_id: string;
  name: string;
  kind: PlaceKind;
  lat: number;
  lng: number;
  address: string;
  created_at: string;
}

/** A gift the giver promises the recipient for unlocking an achievement. */
export interface Gift {
  id: string;
  crew_id: string;
  giver: string;
  recipient: string;
  achievement_id: string;
  text: string;
  surprise: boolean;
  unlocked_at: string | null;
  redeemed_at: string | null;
  created_at: string;
}

/** A real savings balance on a given day. owner null = joint account. */
export interface SavingsSnapshot {
  id: string;
  crew_id: string;
  user_id: string;
  owner: string | null;
  day: string; // YYYY-MM-DD
  balance: number;
  note: string;
  created_at: string;
}

/** Something bought for the safehouse. One of each per couple; `placed` says whether it stands in the room. */
export interface RoomItem {
  id: string;
  crew_id: string;
  item_key: string;
  bought_by: string;
  price: number;
  placed: boolean;
  created_at: string;
}

/** Something the couple put on their calendar. */
export interface CalEvent {
  id: string;
  crew_id: string;
  created_by: string;
  title: string;
  /** YYYY-MM-DD, the day as typed */
  day: string;
  /** HH:MM wall-clock time, or null for all day */
  at_time: string | null;
  /** Comes back every year on the same date (birthdays, anniversaries) */
  yearly: boolean;
  place_id: string | null;
  note: string;
  created_at: string;
  /** A date invitation: the partner asked, and their answer (the server checks who may answer, once) */
  invitee?: string | null;
  invite?: InviteState | null;
  invite_note?: string;
  answered_at?: string | null;
}

export type InviteState = 'pending' | 'yes' | 'no';

/** Notifications: what the partner did in your shared life. Written by the server, read by you. */
export type ActivityCategory = 'plans' | 'money' | 'life' | 'memories' | 'play' | 'chat';
export type ActivityLevel = 'important' | 'regular' | 'minor';
export type ActivityKind =
  | 'plan.added' | 'plan.moved' | 'plan.edited' | 'plan.cancelled'
  | 'date.invited' | 'date.yes' | 'date.no'
  | 'savings.updated' | 'goal.added' | 'goal.done' | 'goal.moved' | 'bill.added'
  | 'future.added' | 'future.done' | 'future.edited'
  | 'decision.added' | 'decision.answered' | 'decision.revealed' | 'decision.made'
  | 'task.assigned' | 'task.done'
  | 'memory.added' | 'memory.edited'
  | 'safehouse.added' | 'mission.new' | 'game.invited'
  | 'chat.message' | 'chat.reacted';
export interface Activity {
  id: string;
  crew_id: string;
  recipient: string;
  actor: string;
  kind: ActivityKind;
  category: ActivityCategory;
  level: ActivityLevel;
  ref_table: string;
  ref_id: string | null;
  data: Record<string, unknown>;
  group_key: string | null;
  count: number;
  created_at: string;
  updated_at: string;
  read_at: string | null;
}
/** The couple's chat. Loaded page by page, apart from the world. */
export type CardType = 'plan' | 'mission' | 'place' | 'memory' | 'game' | 'gift' | 'goal' | 'decision' | 'future';
export const CARD_TYPES: CardType[] = ['plan', 'mission', 'place', 'memory', 'game', 'gift', 'goal', 'decision', 'future'];
export const REACTIONS = ['❤️', '😂', '😮', '😢', '🔥', '👍'] as const;
export type Reaction = (typeof REACTIONS)[number];
export const CHAT_MAX = 4000;
export interface ChatMessage {
  id: string;
  crew_id: string;
  /** null once the person who wrote it has left (their words stay with the partner) */
  sender: string | null;
  body: string;
  media: string | null;
  media_kind: 'photo' | 'gif' | null;
  media_w: number | null;
  media_h: number | null;
  reply_to: string | null;
  card_type: CardType | null;
  card_id: string | null;
  /** written by the server for a date invitation and its answer */
  system: 'date.invited' | 'date.yes' | 'date.no' | null;
  client_id: string | null;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
}
export interface ChatReaction {
  id: string;
  message_id: string;
  user_id: string;
  crew_id: string;
  emoji: string;
  created_at: string;
}
export interface ChatRead {
  user_id: string;
  crew_id: string;
  last_read_at: string;
  /** the chat is open on that phone until then (no push meanwhile) */
  active_until: string | null;
}
export type Preview = 'full' | 'safe' | 'hidden';
export interface NotificationPrefs {
  off: ActivityCategory[];
  quiet: boolean;
  quiet_from: number;
  quiet_to: number;
  quiet_important: boolean;
  preview: Preview;
}
export const DEFAULT_PREFS: NotificationPrefs = { off: [], quiet: true, quiet_from: 23, quiet_to: 8, quiet_important: false, preview: 'safe' };

export interface World {
  crew: Crew;
  profiles: Profile[];
  missions: Mission[];
  shop: ShopItem[];
  purchases: Purchase[];
  dailies: DailyCompletion[];
  money: MoneyEntry[];
  places: Place[];
  gifts: Gift[];
  savings: SavingsSnapshot[];
  room: RoomItem[];
  /** Arcade games, newest first. */
  games: GameMatch[];
  /** Calendar events. */
  events: CalEvent[];
  /** Finance 2.0 */
  categories: MoneyCategoryRow[];
  budgets: Budget[];
  recurring: Recurring[];
  goals: SavingsGoal[];
  goalMoves: GoalMove[];
  /** Shared Life Planner */
  tasks: Task[];
  lists: TaskList[];
  /** Future Together */
  futures: FutureGoal[];
  decisions: Decision[];
  decisionOptions: DecisionOption[];
  /** your own answers, and your partner's once you have both answered */
  decisionAnswers: DecisionAnswer[];
  /** Memories the couple added by hand (the rest of the timeline is read from other rows) */
  memories: Memory[];
  /** My notifications, newest first */
  activity?: Activity[];
}

/** Shared Life Planner: to-dos, chores that come back, and shopping lists. */
export type Repeat = 'none' | 'daily' | 'weekly' | 'monthly';
export const REPEATS: Repeat[] = ['none', 'daily', 'weekly', 'monthly'];
export type ListKind = 'grocery' | 'shopping' | 'other';
export const LIST_KINDS: ListKind[] = ['grocery', 'shopping', 'other'];

export interface TaskList {
  id: string;
  crew_id: string;
  created_by: string;
  title: string;
  kind: ListKind;
  archived: boolean;
  created_at: string;
  updated_at: string;
}

export interface Task {
  id: string;
  crew_id: string;
  created_by: string;
  /** null: a to-do; otherwise an item of that list */
  list_id: string | null;
  title: string;
  note: string;
  /** who takes care of it; null: either of you */
  assignee: string | null;
  due_day: string | null;
  at_time: string | null;
  repeat: Repeat;
  /** the date repeats count from (server-kept) */
  repeat_anchor: string | null;
  remind: boolean;
  done_at: string | null;
  done_by: string | null;
  last_done_on: string | null;
  last_done_by: string | null;
  mission_id: string | null;
  /** a milestone of this Future Together goal */
  goal_id?: string | null;
  created_at: string;
  updated_at: string;
}

/** Future Together: a bigger goal of the couple. Milestones are to-dos (Task.goal_id); the money part is a shared savings goal. */
export interface FutureGoal {
  id: string;
  crew_id: string;
  created_by: string;
  title: string;
  note: string;
  icon: string;
  target_day: string | null;
  savings_goal_id: string | null;
  done_at: string | null;
  created_at: string;
  updated_at: string;
}
export const FUTURE_ICONS = ['star', 'home', 'plane', 'heart', 'baby', 'paw', 'car', 'school', 'briefcase', 'gem', 'sparkles', 'dumbbell'];

/** Decision Center: deciding something together. Each partner answers privately; both see both once both are in. */
export interface Decision {
  id: string;
  crew_id: string;
  created_by: string;
  title: string;
  note: string;
  due_day: string | null;
  /** who has sent their answer (kept by the server) */
  answered: string[];
  final_option_id: string | null;
  final_note: string;
  decided_at: string | null;
  decided_by: string | null;
  created_at: string;
  updated_at: string;
}
export interface DecisionOption {
  id: string;
  crew_id: string;
  decision_id: string;
  created_by: string;
  title: string;
  note: string;
  cost: number | null;
  created_at: string;
  updated_at: string;
}
export interface DecisionAnswer {
  id: string;
  crew_id: string;
  decision_id: string;
  user_id: string;
  /** option id -> 1 (not for me) .. 5 (love it) */
  scores: Record<string, number>;
  priorities: string;
  concerns: string;
  compromise: string;
  max_cost: number | null;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}
export const SCORES = [1, 2, 3, 4, 5] as const;

/** Memories: what a memory is about, for filters and its icon. */
export type MemoryKind = 'date' | 'trip' | 'milestone' | 'home' | 'fun' | 'other';
export const MEMORY_KINDS: MemoryKind[] = ['date', 'trip', 'milestone', 'home', 'fun', 'other'];
export const MAX_MEMORY_PHOTOS = 8;

/** A memory the couple added by hand. */
export interface Memory {
  id: string;
  crew_id: string;
  created_by: string;
  title: string;
  note: string;
  /** YYYY-MM-DD; end_day for something that lasted (a trip) */
  day: string;
  end_day: string | null;
  kind: MemoryKind;
  /** paths in the photo storage, in the order they were added */
  photos: string[];
  place_name: string;
  lat: number | null;
  lng: number | null;
  created_at: string;
  updated_at: string;
}
