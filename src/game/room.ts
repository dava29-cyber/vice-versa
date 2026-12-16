import { achievementTitle, achievementsFor } from './achievements';
import { playerTotals, playerIds } from './stats';
import { savingsTotal } from './savings';
import { formatCash } from './progression';
import type { World } from './types';

/** The places in the room where one thing stands at a time. */
export const SLOTS = [
  'bed', 'nightstand', 'wall', 'curtains', 'closet', 'pet',
  'kitchen', 'fridge', 'coffee', 'dining', 'greenery', 'neon', 'aquarium',
  'tv', 'sofa', 'rug', 'table', 'light', 'plant', 'shelf',
  'games', 'arcade', 'music', 'bar', 'safe',
] as const;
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

const I = (key: string, slot: Slot, name: string, blurb: string, price: number, need?: Need): RoomItemDef =>
  ({ key, slot, name, blurb, price, ...(need ? { need } : {}), ...(price === 0 ? { starter: true } : {}) });

// Mirrors public.room_catalog() in supabase/schema.sql: the server checks prices and conditions from there.
export const ROOM_ITEMS: RoomItemDef[] = [
  // bedroom
  I('mattress', 'bed', 'Mattress on the floor', 'Everyone starts somewhere.', 0),
  I('bed_queen', 'bed', 'Queen bed', 'A real frame. Grown-up stuff.', 1200),
  I('bed_canopy', 'bed', 'Canopy bed', 'String lights and a canopy. Living the dream.', 4000, { level: 5 }),
  I('crate_side', 'nightstand', 'Crate nightstand', 'A milk crate on its side. It holds a phone.', 120),
  I('nightstand_wood', 'nightstand', 'Wood nightstand', 'A drawer, a lamp, a glass of water.', 350),
  I('nightstand_neon', 'nightstand', 'Glow nightstand', 'Lights up pink when you get home.', 900, { level: 3 }),
  I('poster_movie', 'wall', 'Movie poster', 'A crime classic, framed.', 350),
  I('map_nyc', 'wall', 'Map of New York', 'Pins on every place you have been.', 800, { achievement: 'adventure' }),
  I('neon_heart', 'wall', 'Neon heart', 'The heart from your app icon, in glass and gas.', 1800, { achievement: 'romance' }),
  I('blinds', 'curtains', 'Blinds', 'Slats of city light at night.', 200),
  I('curtains_velvet', 'curtains', 'Velvet curtains', 'For the sunset, and the privacy.', 500),
  I('clothes_rack', 'closet', 'Clothes rack', 'Everything you own, on display.', 400),
  I('wardrobe', 'closet', 'Wardrobe', 'Doors that close. Finally.', 1100),
  I('fish_bowl', 'pet', 'Goldfish', 'Named after a getaway car.', 150),
  I('cat_bed', 'pet', 'The cat', 'Sleeps all day, judges all night.', 1500, { level: 4 }),
  // kitchen
  I('kitchenette', 'kitchen', 'Kitchenette', 'A sink, two burners, big dreams.', 0),
  I('kitchen_marble', 'kitchen', 'Marble kitchen', 'Long counters and a real stove.', 2600, { level: 4 }),
  I('fridge_mini', 'fridge', 'Mini fridge', 'Holds exactly one pizza.', 0),
  I('fridge_retro', 'fridge', 'Retro fridge', 'Mint green and rounded.', 1100),
  I('fridge_steel', 'fridge', 'Steel fridge', 'Ice from the door.', 1800),
  I('kettle', 'coffee', 'Kettle', 'Tea for two.', 120),
  I('coffee_machine', 'coffee', 'Coffee machine', 'Morning fuel.', 450),
  I('espresso_bar', 'coffee', 'Espresso bar', 'Brass, steam and latte art.', 1300, { level: 3 }),
  I('table_bistro', 'dining', 'Bistro table', 'Breakfast for two by the window.', 700),
  I('island_bar', 'dining', 'Kitchen island', 'Three stools and a pendant light.', 2800, { level: 6 }),
  I('herb_pots', 'greenery', 'Herb pots', 'Basil, mint, something you forgot.', 120),
  I('tree_fig', 'greenery', 'Fig tree', 'Almost touches the ceiling.', 900),
  I('neon_open', 'neon', 'OPEN sign', 'From a diner that closed. Always open here.', 450),
  I('neon_vv', 'neon', 'VICE VERSA neon', 'Your name in lights.', 1200, { achievement: 'ten' }),
  I('aquarium', 'aquarium', 'Aquarium wall', 'Glowing fish between the kitchen and the lounge.', 2200, { savings: 10000 }),
  // living room
  I('tv_box', 'tv', 'Moving box', 'The TV stand, for now.', 0),
  I('tv_crt', 'tv', 'Old CRT TV', 'One channel. It is enough.', 500),
  I('tv_big', 'tv', 'Big-screen TV', 'Every heist movie, in 4K.', 3500, { achievement: 'heist' }),
  I('couch_thrift', 'sofa', 'Thrift-store couch', 'Mustard yellow. Smells fine, mostly.', 600),
  I('sofa_velvet', 'sofa', 'Velvet sofa', 'Deep red velvet for movie nights.', 2500, { achievement: 'romance' }),
  I('sofa_corner', 'sofa', 'Corner sofa', 'Room for both of you and the cat.', 3800, { level: 7 }),
  I('rug_neon', 'rug', 'Neon rug', 'Pink and cyan, very Vice City.', 400),
  I('rug_persian', 'rug', 'Persian rug', 'From a flea market in Brooklyn.', 1500, { achievement: 'date' }),
  I('table_crate', 'table', 'Crate table', 'Two crates and a board.', 150),
  I('table_glass', 'table', 'Glass coffee table', 'Coasters required.', 650),
  I('bulb', 'light', 'Bare bulb', 'It works. Technically.', 0),
  I('lamp_lava', 'light', 'Lava lamp', 'Slow blobs, warm glow.', 300),
  I('lamp_arc', 'light', 'Arc floor lamp', 'Leans over the sofa like it cares.', 900),
  I('plant_cactus', 'plant', 'Cactus', 'Impossible to kill.', 150),
  I('plant_monstera', 'plant', 'Monstera', 'Big leaves, bigger personality.', 250),
  I('plant_palm', 'plant', 'Palm', 'A little Vice City in New York.', 650, { level: 3 }),
  I('bookshelf', 'shelf', 'Bookshelf', 'Half books, half things you found.', 700),
  I('shelf_vinyl', 'shelf', 'Vinyl wall', 'Every record you ever argued about.', 1300, { level: 5 }),
  // game corner
  I('ping_pong', 'games', 'Ping-pong table', 'First to eleven does the dishes.', 1800),
  I('pool_table', 'games', 'Pool table', 'Green felt, low lamp, big talk.', 4500, { level: 6 }),
  I('pinball', 'arcade', 'Pinball machine', 'Tilt at your own risk.', 3500, { level: 7 }),
  I('arcade', 'arcade', 'Arcade cabinet', 'Sea Battle, 8-Ball and Skyline. Tap to play.', 5000, { level: 10 }),
  I('record_player', 'music', 'Record player', 'Tap it for a song.', 900, { achievement: 'streak3' }),
  I('jukebox', 'music', 'Jukebox', 'Bubbles, chrome and one more song.', 3000, { level: 8 }),
  I('bar_cart', 'bar', 'Bar cart', 'Two glasses and something golden.', 800),
  I('home_bar', 'bar', 'Home bar', 'Stools, a counter and a neon glow.', 2400, { level: 5 }),
  I('piggy', 'safe', 'Piggy bank', 'Your first $5,000 saved.', 200, { savings: 5000 }),
  I('safe_gold', 'safe', 'Gold safe', 'Your first $25,000 saved.', 1000, { savings: 25000 }),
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
