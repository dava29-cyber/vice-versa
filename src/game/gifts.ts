import { achievementsFor } from './achievements';
import type { Gift, World } from './types';

export type GiftState = 'waiting' | 'unlocked' | 'redeemed';

function achievementUnlocked(world: World, userId: string, achievementId: string, now: number): boolean {
  return achievementsFor(world, userId, now).some((a) => a.id === achievementId && a.unlocked);
}

/** Once recorded as unlocked a gift stays unlocked, even if its achievement later relocks. */
export function giftState(g: Gift, world: World, now = Date.now()): GiftState {
  if (g.redeemed_at) return 'redeemed';
  if (g.unlocked_at || achievementUnlocked(world, g.recipient, g.achievement_id, now)) return 'unlocked';
  return 'waiting';
}

/** Gifts for `uid` whose achievement is unlocked now but whose unlock has not been recorded yet. */
export function newlyUnlockedGifts(world: World, uid: string, now = Date.now()): Gift[] {
  const mine = world.gifts.filter((g) => g.recipient === uid && !g.unlocked_at && !g.redeemed_at);
  if (!mine.length) return [];
  const unlocked = new Set(achievementsFor(world, uid, now).filter((a) => a.unlocked).map((a) => a.id));
  return mine.filter((g) => unlocked.has(g.achievement_id));
}

export function giftFor(world: World, recipient: string, achievementId: string): Gift | undefined {
  return world.gifts.find((g) => g.recipient === recipient && g.achievement_id === achievementId);
}

/** The giver may change or remove a gift only until it unlocks; afterwards it is owed. */
export function canEditGift(g: Gift | undefined, world: World, now = Date.now()): boolean {
  return !g || giftState(g, world, now) === 'waiting';
}
