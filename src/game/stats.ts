import { DIRECTOR_XP, levelInfo, type LevelInfo } from './progression';
import { isCoop, recipientsOf } from './missionFlow';
import type { Category, World } from './types';

/** Local calendar day, YYYY-MM-DD. */
export function dayKey(d: Date | number | string): string {
  const x = new Date(d);
  const mm = String(x.getMonth() + 1).padStart(2, '0');
  const dd = String(x.getDate()).padStart(2, '0');
  return `${x.getFullYear()}-${mm}-${dd}`;
}

export interface PlayerTotals {
  xp: number;
  cash: number;
  earned: number;
  spent: number;
  level: LevelInfo;
  completed: number;
  failed: number;
  sent: number;
  successRate: number; // 0..1, 1 when nothing attempted
  proofs: number;
  secrets: number;
  coop: number;
  dailies: number;
  purchases: number;
  moneyDays: number;
  streak: number;
  byCategory: Record<Category, number>;
}

export function playerIds(world: World): string[] {
  return world.profiles.map((p) => p.id);
}

export function partnerOf(world: World, me: string) {
  return world.profiles.find((p) => p.id !== me) ?? null;
}

export function playerTotals(world: World, userId: string, now = Date.now()): PlayerTotals {
  const ids = playerIds(world);
  const byCategory: Record<Category, number> = {
    errand: 0, romance: 0, date: 0, adventure: 0, challenge: 0, heist: 0,
  };
  let xp = 0, earned = 0, completed = 0, failed = 0, proofs = 0, secrets = 0, coop = 0;
  const activeDays = new Set<string>();

  for (const m of world.missions) {
    const mine = recipientsOf(m, ids).includes(userId);
    if (m.status === 'completed') {
      if (mine) {
        xp += m.xp_reward;
        earned += m.cash_reward;
        completed++;
        byCategory[m.category]++;
        if (m.is_secret) secrets++;
        if (isCoop(m)) coop++;
        if (m.completed_at) activeDays.add(dayKey(m.completed_at));
      }
      if (m.created_by === userId && !isCoop(m)) xp += DIRECTOR_XP;
      if (m.submitted_by === userId && m.proof_path) proofs++;
    } else if (m.status === 'failed' && mine) {
      failed++;
    }
  }

  const myDailies = world.dailies.filter((d) => d.user_id === userId);
  for (const d of myDailies) {
    xp += d.xp;
    earned += d.cash;
    activeDays.add(d.created_at ? dayKey(d.created_at) : d.day); // the day it was really done, as the server counts it
  }

  const myPurchases = world.purchases.filter((p) => p.buyer === userId);
  // rewards from the partner's shop and things bought for the safehouse
  const spent = myPurchases.reduce((s, p) => s + p.price, 0)
    + (world.room ?? []).filter((r) => r.bought_by === userId).reduce((s, r) => s + r.price, 0);

  return {
    xp,
    cash: earned - spent,
    earned,
    spent,
    level: levelInfo(xp),
    completed,
    failed,
    sent: world.missions.filter((m) => m.created_by === userId && m.accepted_at).length, // only missions the partner took on
    successRate: completed + failed === 0 ? 1 : completed / (completed + failed),
    proofs,
    secrets,
    coop,
    dailies: myDailies.length,
    purchases: myPurchases.length,
    moneyDays: new Set((world.money ?? []).filter((e) => e.user_id === userId).map((e) => (e.created_at ? dayKey(e.created_at) : e.day))).size,
    streak: streakFrom(activeDays, now),
    byCategory,
  };
}

/** Consecutive active days ending today (or yesterday, so the streak survives until midnight). */
export function streakFrom(days: Set<string>, now: number): number {
  const cursor = new Date(now);
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let n = 0;
  while (days.has(dayKey(cursor))) {
    n++;
    cursor.setDate(cursor.getDate() - 1);
  }
  return n;
}

export function canAfford(world: World, userId: string, price: number): boolean {
  return playerTotals(world, userId).cash >= price;
}

export function daysTogether(startedOn: string | null, now = Date.now()): number | null {
  if (!startedOn) return null;
  // whole calendar days between the two local dates (a day with a clock change is still one day)
  const [y, m, d] = startedOn.split('-').map(Number);
  const t = new Date(now);
  const days = Math.round((Date.UTC(t.getFullYear(), t.getMonth(), t.getDate()) - Date.UTC(y, m - 1, d)) / 86_400_000);
  return Math.max(0, days);
}
