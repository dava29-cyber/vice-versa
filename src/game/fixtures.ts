import type { Mission, World } from './types';

export const A = 'aaaaaaaa-0000-0000-0000-000000000001';
export const B = 'bbbbbbbb-0000-0000-0000-000000000002';

let n = 0;
export function mkMission(p: Partial<Mission> = {}): Mission {
  n++;
  return {
    id: `m${n}`,
    crew_id: 'c1',
    created_by: A,
    assignee: B,
    category: 'errand',
    title: 'Test',
    briefing: '',
    difficulty: 2,
    xp_reward: 100,
    cash_reward: 250,
    reward_text: '',
    objectives: [],
    lat: null,
    lng: null,
    place_name: '',
    radius_m: 150,
    deadline: null,
    is_secret: false,
    unlock_at: null,
    unlocked_at: null,
    requires_proof: false,
    status: 'offered',
    proof_path: null,
    proof_note: '',
    submitted_by: null,
    accepted_at: null,
    submitted_at: null,
    completed_at: null,
    created_at: '2026-12-01T10:00:00.000Z',
    updated_at: '2026-12-01T10:00:00.000Z',
    ...p,
  };
}

export function mkWorld(p: Partial<World> = {}): World {
  const prof = (id: string, name: string) => ({
    id, crew_id: 'c1', name, title: '', color: '#ff2e88', avatar_path: null,
    share_location: false, lat: null, lng: null, location_at: null, locale: 'en', created_at: '2026-01-01T00:00:00Z',
  });
  return {
    crew: { id: 'c1', name: 'Crew', invite_code: 'ABC123', started_on: '2025-06-01', monthly_goal: 500, savings_goal: null, savings_goal_label: '', created_at: '' },
    profiles: [prof(A, 'Alex'), prof(B, 'Sam')],
    missions: [],
    shop: [],
    purchases: [],
    dailies: [],
    money: [],
    places: [],
    gifts: [],
    savings: [],
    room: [], games: [], events: [],
    categories: [], budgets: [], recurring: [], goals: [], goalMoves: [], tasks: [], lists: [], futures: [], decisions: [], decisionOptions: [], decisionAnswers: [], memories: [],
    ...p,
  };
}

let k = 0;
export function mkMoney(p: Partial<import('./types').MoneyEntry>): import('./types').MoneyEntry {
  k++;
  return { id: `e${k}`, crew_id: 'c1', user_id: A, day: '2026-11-03', kind: 'spent', amount: 10, category: 'food', note: '', created_at: '', ...p };
}
