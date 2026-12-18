import type { VBackend } from '../v/types';
import type { GameKind, GameMatch } from '../arcade/types';
import type { SeaMove, Ship } from '../arcade/sea';
import type { Mission, MoneyEntry, Profile, ShopItem, World, Crew, Place, Gift, SavingsSnapshot, CalEvent, MoneyCategoryRow, Budget, Recurring, SavingsGoal, GoalMove, Task, TaskList, FutureGoal, Decision, DecisionOption, DecisionAnswer, Memory, NotificationPrefs, CardType, ChatMessage, ChatReaction, ChatRead, BreakupRule } from '../game/types';

export interface Session {
  userId: string;
  email: string;
}

export type NewMission = Omit<
  Mission,
  'id' | 'crew_id' | 'created_by' | 'created_at' | 'updated_at' | 'status' | 'proof_path' |
  'proof_note' | 'submitted_by' | 'accepted_at' | 'submitted_at' | 'completed_at' | 'unlocked_at'
>;

export type NewShopItem = Pick<ShopItem, 'title' | 'description' | 'price' | 'icon'>;
export type NewMoney = Pick<MoneyEntry, 'day' | 'kind' | 'amount' | 'category' | 'note'> & { scope?: MoneyEntry['scope']; private?: boolean };
export type NewCategory = Pick<MoneyCategoryRow, 'kind' | 'label' | 'icon'>;
export type NewBudget = Pick<Budget, 'owner' | 'category' | 'amount'>;
export type NewRecurring = Pick<Recurring, 'owner' | 'kind' | 'name' | 'amount' | 'category' | 'cadence' | 'first_due' | 'end_day' | 'remind'>;
export type NewGoal = Pick<SavingsGoal, 'owner' | 'title' | 'target' | 'target_day' | 'tracks' | 'note'>;
export type NewGoalMove = Pick<GoalMove, 'goal_id' | 'day' | 'amount' | 'note'>;
export type NewTask = Pick<Task, 'list_id' | 'title' | 'note' | 'assignee' | 'due_day' | 'at_time' | 'repeat' | 'remind'> & { goal_id?: string | null };
export type NewTaskList = Pick<TaskList, 'title' | 'kind'>;
export type NewMemory = Pick<Memory, 'title' | 'note' | 'day' | 'end_day' | 'kind' | 'photos' | 'place_name' | 'lat' | 'lng'>;
export type NewFuture = Pick<FutureGoal, 'title' | 'note' | 'icon' | 'target_day' | 'savings_goal_id'>;
export type NewDecision = Pick<Decision, 'title' | 'note' | 'due_day'>;
export type NewDecisionOption = Pick<DecisionOption, 'decision_id' | 'title' | 'note' | 'cost'>;
export type DecisionAnswerFields = Pick<DecisionAnswer, 'scores' | 'priorities' | 'concerns' | 'compromise' | 'max_cost'>;
export type NewPlace = Pick<Place, 'name' | 'kind' | 'lat' | 'lng' | 'address'>;
export type NewEvent = Pick<CalEvent, 'title' | 'day' | 'at_time' | 'yearly' | 'place_id' | 'note'> & { invitee?: string | null };
export type NewGift = Pick<Gift, 'recipient' | 'achievement_id' | 'text' | 'surprise'>;
export type NewSavings = Pick<SavingsSnapshot, 'owner' | 'day' | 'balance' | 'note'>;
/** A chat message as the phone sends it; `client_id` makes a resend after a lost connection land once. */
export type NewChat = {
  body?: string; media?: string; media_kind?: 'photo' | 'gif'; media_w?: number; media_h?: number;
  reply_to?: string | null; card_type?: CardType; card_id?: string; client_id: string;
};
export type ChatPage = { messages: ChatMessage[]; reactions: ChatReaction[]; reads: ChatRead[] };
export type ChatEvent = { type: 'change'; table?: string } | { type: 'typing'; user: string };

export interface Backend {
  mode: 'demo' | 'live';
  /** V, the optional AI companion: its own storage, apart from everything else. null when V is not set up. */
  v: VBackend | null;
  getSession(): Promise<Session | null>;
  onAuthChange(cb: (s: Session | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  /** invite: a beta code, or the couple code of the partner who is waiting (the closed beta asks for one). */
  signUp(email: string, password: string, name: string, invite: string): Promise<{ needsConfirm: boolean }>;
  /** Email a link to set a new password. */
  resetPassword(email: string): Promise<void>;
  /** Set a new password: after the link from resetPassword signed me in. */
  updatePassword(password: string): Promise<void>;
  signOut(): Promise<void>;

  myProfile(): Promise<Profile | null>;
  /** rule: what happens to what we share if one of us leaves. beta: a beta code typed now (sign-up's is used otherwise). */
  createCrew(name: string, startedOn: string | null, rule: BreakupRule, beta?: string): Promise<void>;
  /** Leave the couple and keep my account; what stays follows the couple's rule. */
  leaveCrew(): Promise<void>;
  /** Alone: sets the rule. Two of us: proposes it, or agrees to my partner's proposal. */
  setAfterBreakup(rule: BreakupRule): Promise<void>;
  /** Words for the people who make the app; nothing else is sent. */
  sendFeedback(body: string): Promise<void>;
  /** The app was opened today (a day and a couple, nothing else): for the owner's weekly active couples. */
  markSeen(): Promise<void>;
  joinCrew(code: string): Promise<void>;
  /** Everything the crew can see. Null when the player has no crew yet. */
  load(): Promise<World | null>;
  /** Calls `cb` whenever something in the crew changes (other phone, other tab). A delete passes the deleted
   *  row's id, which may belong to another crew: the store checks it against what it holds. */
  /** `row` names the table and id of an inserted or updated row, when the backend knows it. */
  subscribe(crewId: string, cb: (deletedId?: string, row?: { table: string; id: string }) => void): () => void;

  insertMission(m: NewMission): Promise<Mission>;
  patchMission(id: string, patch: Partial<Mission>): Promise<void>;
  deleteMission(id: string): Promise<void>;
  /** Reveal a secret mission for its player: the server checks the time, or that `at` is at the marker. */
  revealMission(id: string, at?: { lat: number; lng: number } | null): Promise<void>;
  /** Tick or untick one objective on the mission as it is now (two phones never undo each other). */
  tickObjective(id: string, objective: string, done: boolean): Promise<void>;
  updateProfile(patch: Partial<Profile>): Promise<void>;
  updateCrew(patch: Partial<Pick<Crew, 'name' | 'started_on' | 'monthly_goal' | 'savings_goal' | 'savings_goal_label' | 'mode' | 'frame_photo'>>): Promise<void>;
  /** Remove my photos, then my account and everything I took part in; the couple stays with my partner. Signs out. */
  /** keepForPartner: what the two of you share stays with your partner; otherwise it goes for both. */
  deleteAccount(keepForPartner: boolean): Promise<void>;

  uploadPhoto(blob: Blob): Promise<string>;
  photoUrl(path: string): Promise<string>;

  addShopItem(item: NewShopItem): Promise<void>;
  deleteShopItem(id: string): Promise<void>;
  /** Buy a reward from the partner's shop; the server checks the price and your cash. */
  buyItem(itemId: string): Promise<void>;
  redeem(purchaseId: string): Promise<void>;
  /** Tick off one of today's daily challenges; the server checks it is one of yours and sets the reward. */
  completeDaily(day: string, challengeKey: string): Promise<void>;
  addMoney(e: NewMoney): Promise<void>;
  /** Correct one of your own entries. */
  updateMoney(id: string, patch: Partial<NewMoney>): Promise<void>;
  deleteMoney(id: string): Promise<void>;

  addPlace(p: NewPlace): Promise<void>;
  updatePlace(id: string, patch: Partial<NewPlace>): Promise<void>;
  deletePlace(id: string): Promise<void>;
  /** The couple's calendar: either partner adds, edits and deletes any event. Returns the new id. */
  addEvent(e: NewEvent): Promise<string>;
  updateEvent(id: string, patch: Partial<NewEvent>): Promise<void>;
  deleteEvent(id: string): Promise<void>;
  /** Creates or replaces the gift for this recipient and achievement. */
  setGift(g: NewGift): Promise<void>;
  deleteGift(id: string): Promise<void>;
  /** The recipient opens a gift once the server agrees the achievement is reached. Returns the gift's text. */
  unlockGift(id: string): Promise<string>;
  redeemGift(id: string): Promise<void>;
  addSavings(s: NewSavings): Promise<void>;
  /** Buy something for the safehouse with your mission cash; the server checks price, cash and what opens it. */
  buyRoomItem(key: string): Promise<void>;
  /** Put a bought thing in its spot (whatever stood there is put away), or put it away. */
  placeRoomItem(key: string, placed: boolean): Promise<void>;
  /** Correct one of your own balance updates (the account stays the same). */
  updateSavings(id: string, patch: Partial<Omit<NewSavings, 'owner'>>): Promise<void>;
  deleteSavings(id: string): Promise<void>;

  /** Finance 2.0. Own categories are archived, never deleted. Returns the new id. */
  addCategory(c: NewCategory): Promise<string>;
  updateCategory(id: string, patch: Partial<Pick<MoneyCategoryRow, 'label' | 'icon' | 'archived'>>): Promise<void>;
  /** One budget per owner and category: sets it, or changes the one there is. */
  setBudget(b: NewBudget): Promise<void>;
  deleteBudget(id: string): Promise<void>;
  addRecurring(r: NewRecurring): Promise<string>;
  updateRecurring(id: string, patch: Partial<NewRecurring>): Promise<void>;
  deleteRecurring(id: string): Promise<void>;
  /** Settle the next due date: with an amount it logs a real entry, without one it skips this time. */
  settleRecurring(id: string, due: string, amount: number | null, paidOn: string, note?: string): Promise<void>;
  addGoal(g: NewGoal): Promise<string>;
  updateGoal(id: string, patch: Partial<NewGoal & Pick<SavingsGoal, 'done_at'>>): Promise<void>;
  deleteGoal(id: string): Promise<void>;
  addGoalMove(m: NewGoalMove): Promise<void>;
  deleteGoalMove(id: string): Promise<void>;
  /** Shared Life Planner. Both partners plan everything; who ticked what off is written by the server. */
  addTask(t: NewTask): Promise<string>;
  updateTask(id: string, patch: Partial<NewTask & Pick<Task, 'done_at' | 'mission_id'>>): Promise<void>;
  deleteTasks(ids: string[]): Promise<void>;
  /** Tick off a chore that comes back: it moves to its next date. `expect` is the date this phone showed. */
  completeTask(id: string, expect: string, onDay: string): Promise<string>;
  addList(l: NewTaskList): Promise<string>;
  updateList(id: string, patch: Partial<NewTaskList & Pick<TaskList, 'archived'>>): Promise<void>;
  deleteList(id: string): Promise<void>;
  addFuture(f: NewFuture): Promise<string>;
  updateFuture(id: string, patch: Partial<NewFuture & Pick<FutureGoal, 'done_at'>>): Promise<void>;
  /** its milestones stay in the planner as plain to-dos */
  deleteFuture(id: string): Promise<void>;
  addDecision(d: NewDecision): Promise<string>;
  /** the final call: `decided_at` set means decided now, by you (the server stamps both) */
  updateDecision(id: string, patch: Partial<NewDecision & Pick<Decision, 'final_option_id' | 'final_note' | 'decided_at'>>): Promise<void>;
  deleteDecision(id: string): Promise<void>;
  addDecisionOption(o: NewDecisionOption): Promise<string>;
  updateDecisionOption(id: string, patch: Partial<Pick<DecisionOption, 'title' | 'note' | 'cost'>>): Promise<void>;
  deleteDecisionOption(id: string): Promise<void>;
  /** your private answer: kept as a draft, or sent (`sent`); it can change until you have both sent yours */
  saveDecisionAnswer(decisionId: string, a: DecisionAnswerFields, sent: boolean): Promise<void>;
  /** Memories: either of you may add, change or delete one; its photos stay in the storage */
  addMemory(m: NewMemory): Promise<string>;
  updateMemory(id: string, patch: Partial<NewMemory>): Promise<void>;
  deleteMemory(id: string): Promise<void>;

  /** Challenge the partner. Returns the new game's id. */
  inviteGame(kind: GameKind, start?: object): Promise<string>;
  answerGame(id: string, accept: boolean): Promise<void>;
  /** Cancel an invite, or give up (the other player wins). */
  leaveGame(id: string): Promise<void>;
  /** A pool shot or Skyline block, made on top of move number `atSeq`. */
  gameMove(id: string, atSeq: number, move: unknown, state: unknown, nextTurn: string, winner?: string | null): Promise<void>;
  soloScore(kind: GameKind, score: number): Promise<void>;
  seaPlace(id: string, ships: Ship[]): Promise<void>;
  /** The server resolves the shot against the hidden fleet. */
  seaFire(id: string, cell: number): Promise<SeaMove>;
  /** My own fleet, and both fleets once the game is over. */
  seaFleets(id: string): Promise<{ player: string; ships: Ship[] }[]>;
  /** Fresh copy of one game, straight from the server. */
  getGame(id: string): Promise<GameMatch | null>;
  /** Calls `cb` with the game each time it changes (fast path while a game is open), and tells the other
   *  phone this player is looking at it (`here`), so moves don't also send a push to someone watching. */
  watchGame(id: string, me: string, cb: (m: GameMatch) => void): { stop: () => void; here: (uid: string) => boolean };

  /** Notifications: mark my feed lines read (or all of them). */
  markActivityRead(ids: string[] | 'all'): Promise<void>;
  /** My own notification settings (the defaults until I change one). */
  getNotificationPrefs(): Promise<NotificationPrefs>;
  saveNotificationPrefs(p: NotificationPrefs): Promise<void>;
  /** Answer a date invitation: only the invited partner, once. */
  answerInvite(eventId: string, yes: boolean, note?: string): Promise<void>;
  /** Take back my own invitation while it has no answer (the plan stays). */
  cancelInvite(eventId: string): Promise<void>;

  /** The chat, apart from the world: the 50 messages before `before` (the newest without it), with their
   *  reactions and both read marks. */
  chatPage(before?: string, limit?: number): Promise<ChatPage>;
  /** Send a message. Sent twice with the same client_id, it lands once (the second call returns the first). */
  sendChat(m: NewChat): Promise<ChatMessage>;
  /** Change the text of my own message (it shows "edited"). */
  editChat(id: string, body: string): Promise<void>;
  /** Delete my own message for both of us ("Message deleted" stays); its photo goes from the storage first. */
  deleteChat(id: string): Promise<void>;
  /** My reaction on a message: one of REACTIONS, or null to take it back. */
  reactChat(id: string, emoji: string | null): Promise<void>;
  /** I have read up to `at` (never moves back); my chat lines in the feed are read too. */
  markChatRead(at: string): Promise<void>;
  /** The chat is open on this phone for the next 45 s: no push for new messages meanwhile. */
  chatActive(): Promise<void>;
  /** The partner's messages I have not read. */
  chatUnread(): Promise<number>;
  searchChat(q: string): Promise<ChatMessage[]>;
  /** Upload a chat photo (already compressed) or GIF (as it is). Returns the storage path. */
  uploadChatMedia(blob: Blob, kind: 'photo' | 'gif'): Promise<string>;
  /** Live chat: `change` when a message, reaction or read mark changes; `typing` when the partner types.
   *  `typing()` tells the partner I am typing. */
  subscribeChat(crewId: string, on: (e: ChatEvent) => void): { typing(): void; off(): void };

  savePushSubscription(sub: PushSubscriptionJSON): Promise<void>;
  /** Push notification to another player. Never throws. */
  notify(to: string, title: string, body: string, url?: string, tag?: string): Promise<void>;

  /** Demo only: play as the other player (simulates the other phone). */
  switchPlayer?(): void;
}
