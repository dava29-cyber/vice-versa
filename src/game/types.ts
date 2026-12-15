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
  created_at: string;
}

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
  created_at: string;
}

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
}

export interface World {
  crew: Crew;
  profiles: Profile[];
  missions: Mission[];
  shop: ShopItem[];
  purchases: Purchase[];
  dailies: DailyCompletion[];
  money: MoneyEntry[];
}
