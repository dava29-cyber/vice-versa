import { achievementTitle, achievementsFor } from './achievements';
import { playerTotals, playerIds } from './stats';
import { savingsTotal } from './savings';
import { formatCash } from './progression';
import type { World } from './types';

/** The places in the room where one thing stands at a time. */
export const SLOTS = ['bed', 'sofa', 'tv', 'rug', 'light', 'plant', 'wall', 'curtains', 'music', 'arcade', 'safe'] as const;
export type Slot = (typeof SLOTS)[number];

/** What opens an item: a level either of you reached, an achievement either of you has, or your savings total. */
export type Need = { level: number } | { achievement: string } | { savings: number };

export interface RoomItemDef {
  key: string;
  slot: Slot;
  name: string;
  /** One line, shown in the shop and when the item is tapped. */
  blurb: string;
  price: number;
  need?: Need;
  /** Already in the room from day one (free, can't be bought). */
  starter?: boolean;
}

// Mirrors public.room_catalog() in supabase/schema.sql: the server checks prices and conditions from there.
export const ROOM_ITEMS: RoomItemDef[] = [
  { key: 'mattress', slot: 'bed', name: 'Mattress on the floor', blurb: 'Everyone starts somewhere.', price: 0, starter: true },
  { key: 'bed_queen', slot: 'bed', name: 'Queen bed', blurb: 'A real frame. Grown-up stuff.', price: 1200 },
  { key: 'bed_canopy', slot: 'bed', name: 'Canopy bed', blurb: 'String lights and a canopy. Living the dream.', price: 4000, need: { level: 5 } },
  { key: 'couch_thrift', slot: 'sofa', name: 'Thrift-store couch', blurb: 'Mustard yellow. Smells fine, mostly.', price: 600 },
  { key: 'sofa_velvet', slot: 'sofa', name: 'Velvet sofa', blurb: 'Deep red velvet for movie nights.', price: 2500, need: { achievement: 'romance' } },
  { key: 'tv_box', slot: 'tv', name: 'Moving box', blurb: 'The TV stand, for now.', price: 0, starter: true },
  { key: 'tv_crt', slot: 'tv', name: 'Old CRT TV', blurb: 'One channel. It is enough.', price: 500 },
  { key: 'tv_big', slot: 'tv', name: 'Big-screen TV', blurb: 'Every heist movie, in 4K.', price: 3500, need: { achievement: 'heist' } },
  { key: 'rug_neon', slot: 'rug', name: 'Neon rug', blurb: 'Pink and cyan, very Vice City.', price: 400 },
  { key: 'rug_persian', slot: 'rug', name: 'Persian rug', blurb: 'From a flea market in Brooklyn.', price: 1500, need: { achievement: 'date' } },
  { key: 'bulb', slot: 'light', name: 'Bare bulb', blurb: 'It works. Technically.', price: 0, starter: true },
  { key: 'lamp_lava', slot: 'light', name: 'Lava lamp', blurb: 'Slow blobs, warm glow.', price: 300 },
  { key: 'neon_vv', slot: 'light', name: 'VICE VERSA neon', blurb: 'Your name in lights.', price: 1200, need: { achievement: 'ten' } },
  { key: 'plant_cactus', slot: 'plant', name: 'Cactus', blurb: 'Impossible to kill.', price: 150 },
  { key: 'plant_monstera', slot: 'plant', name: 'Monstera', blurb: 'Big leaves, bigger personality.', price: 250 },
  { key: 'poster_movie', slot: 'wall', name: 'Movie poster', blurb: 'A crime classic, framed.', price: 350 },
  { key: 'map_nyc', slot: 'wall', name: 'Map of New York', blurb: 'Pins on every place you have been.', price: 800, need: { achievement: 'adventure' } },
  { key: 'curtains_velvet', slot: 'curtains', name: 'Velvet curtains', blurb: 'For the sunset, and the privacy.', price: 500 },
  { key: 'record_player', slot: 'music', name: 'Record player', blurb: 'Tap it for a song.', price: 900, need: { achievement: 'streak3' } },
  { key: 'arcade', slot: 'arcade', name: 'Arcade cabinet', blurb: 'Out of order. Games are coming.', price: 5000, need: { level: 10 } },
  { key: 'piggy', slot: 'safe', name: 'Piggy bank', blurb: 'Your first $5,000 saved.', price: 200, need: { savings: 5000 } },
  { key: 'safe_gold', slot: 'safe', name: 'Gold safe', blurb: 'Your first $25,000 saved.', price: 1000, need: { savings: 25000 } },
];

export const itemByKey = (key: string) => ROOM_ITEMS.find((i) => i.key === key);

/** What stands in each slot: the placed purchase, else the starter piece, else nothing. */
export function roomLayout(world: World): Record<Slot, RoomItemDef | null> {
  const out = {} as Record<Slot, RoomItemDef | null>;
  for (const slot of SLOTS) out[slot] = ROOM_ITEMS.find((i) => i.slot === slot && i.starter) ?? null;
  for (const r of world.room ?? []) {
    const def = itemByKey(r.item_key);
    if (def && r.placed) out[def.slot] = def;
  }
  return out;
}

export function needLabel(need: Need): string {
  if ('level' in need) return `Reach level ${need.level}`;
  if ('savings' in need) return `Save ${formatCash(need.savings)} together`;
  return `Unlock “${achievementTitle(need.achievement)}”`;
}

export function unlockStatus(item: RoomItemDef, world: World, now = Date.now()): { open: boolean; reason?: string } {
  const need = item.need;
  if (!need) return { open: true };
  const ids = playerIds(world);
  let open: boolean;
  if ('level' in need) open = ids.some((id) => playerTotals(world, id, now).level.level >= need.level);
  else if ('savings' in need) open = savingsTotal(world.savings) >= need.savings;
  else open = ids.some((id) => achievementsFor(world, id, now).some((a) => a.id === need.achievement && a.unlocked));
  return open ? { open } : { open, reason: needLabel(need) };
}

export function canBuy(item: RoomItemDef, world: World, userId: string, now = Date.now()): { ok: boolean; reason?: string } {
  if (item.starter) return { ok: false, reason: 'Already in the room' };
  if ((world.room ?? []).some((r) => r.item_key === item.key)) return { ok: false, reason: 'Already yours' };
  const u = unlockStatus(item, world, now);
  if (!u.open) return { ok: false, reason: u.reason };
  if (playerTotals(world, userId, now).cash < item.price) return { ok: false, reason: `Not enough mission cash (${formatCash(item.price)})` };
  return { ok: true };
}
