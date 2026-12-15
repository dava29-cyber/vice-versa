import type { DailyCompletion, Mission, MoneyEntry, Profile, Purchase, ShopItem, World, Crew, Place, Gift, SavingsSnapshot } from '../game/types';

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
export type NewPurchase = Pick<Purchase, 'item_id' | 'seller' | 'title' | 'price'>;
export type NewMoney = Pick<MoneyEntry, 'day' | 'kind' | 'amount' | 'category' | 'note'>;
export type NewDaily = Pick<DailyCompletion, 'day' | 'challenge_key' | 'xp' | 'cash' | 'proof_path'>;
export type NewPlace = Pick<Place, 'name' | 'kind' | 'lat' | 'lng' | 'address'>;
export type NewGift = Pick<Gift, 'recipient' | 'achievement_id' | 'text' | 'surprise'>;
export type NewSavings = Pick<SavingsSnapshot, 'owner' | 'day' | 'balance' | 'note'>;

export interface Backend {
  mode: 'demo' | 'live';
  getSession(): Promise<Session | null>;
  onAuthChange(cb: (s: Session | null) => void): () => void;
  signIn(email: string, password: string): Promise<void>;
  signUp(email: string, password: string, name: string): Promise<{ needsConfirm: boolean }>;
  signOut(): Promise<void>;

  myProfile(): Promise<Profile | null>;
  createCrew(name: string, startedOn: string | null): Promise<void>;
  joinCrew(code: string): Promise<void>;
  /** Everything the crew can see. Null when the player has no crew yet. */
  load(): Promise<World | null>;
  /** Calls `cb` whenever something in the crew changes (other phone, other tab). */
  subscribe(crewId: string, cb: () => void): () => void;

  insertMission(m: NewMission): Promise<Mission>;
  patchMission(id: string, patch: Partial<Mission>): Promise<void>;
  deleteMission(id: string): Promise<void>;
  updateProfile(patch: Partial<Profile>): Promise<void>;
  updateCrew(patch: Partial<Pick<Crew, 'name' | 'started_on' | 'monthly_goal' | 'savings_goal' | 'savings_goal_label'>>): Promise<void>;

  uploadPhoto(blob: Blob): Promise<string>;
  photoUrl(path: string): Promise<string>;

  addShopItem(item: NewShopItem): Promise<void>;
  deleteShopItem(id: string): Promise<void>;
  addPurchase(p: NewPurchase): Promise<void>;
  redeem(purchaseId: string): Promise<void>;
  completeDaily(d: NewDaily): Promise<void>;
  addMoney(e: NewMoney): Promise<void>;
  deleteMoney(id: string): Promise<void>;

  addPlace(p: NewPlace): Promise<void>;
  updatePlace(id: string, patch: Partial<NewPlace>): Promise<void>;
  deletePlace(id: string): Promise<void>;
  /** Creates or replaces the gift for this recipient and achievement. */
  setGift(g: NewGift): Promise<void>;
  deleteGift(id: string): Promise<void>;
  patchGift(id: string, patch: Partial<Pick<Gift, 'unlocked_at' | 'redeemed_at'>>): Promise<void>;
  addSavings(s: NewSavings): Promise<void>;
  deleteSavings(id: string): Promise<void>;

  savePushSubscription(sub: PushSubscriptionJSON): Promise<void>;
  /** Push notification to another player. Never throws. */
  notify(to: string, title: string, body: string, url?: string): Promise<void>;

  /** Demo only: play as the other player (simulates the other phone). */
  switchPlayer?(): void;
}
