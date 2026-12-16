import { achievementTitle, achievementsFor, togetherFor, type TogetherId } from './achievements';
import { playerTotals, playerIds } from './stats';
import { savingsTotal } from './savings';
import { formatCash } from './progression';
import type { World } from './types';
import { fill, tr } from '../i18n';

/** The places in the room where one thing stands at a time. */
export const SLOTS = [
  'bed', 'nightstand', 'wall', 'curtains', 'closet', 'pet',
  'kitchen', 'fridge', 'coffee', 'dining', 'greenery', 'neon', 'aquarium',
  'tv', 'sofa', 'rug', 'table', 'light', 'plant', 'shelf',
  'games', 'arcade', 'music', 'bar', 'safe',
] as const;
export type Slot = (typeof SLOTS)[number];

/** What opens an item: a level either of you reached, an achievement either of you has, your savings total,
 *  or a couple achievement (a goal you reached together). */
export type Need = { level: number } | { achievement: string } | { savings: number } | { together: TogetherId };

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

/** Names and blurbs come from the active language each time they are read (the dictionary's room.items). */
const I = (key: string, slot: Slot, price: number, need?: Need): RoomItemDef => ({
  key, slot, price, ...(need ? { need } : {}), ...(price === 0 ? { starter: true } : {}),
  get name() { return (tr().room.items as Record<string, { name: string }>)[key]?.name ?? key; },
  get blurb() {
    const b = (tr().room.items as Record<string, { blurb: string }>)[key]?.blurb ?? '';
    return need && 'savings' in need ? fill(b, { amt: formatCash(need.savings) }) : b;
  },
});

/** A slot's name in the active language: "Bedroom wall" · "Стена спальни". */
export const slotName = (slot: Slot) => tr().room.slots[slot];

// Mirrors public.room_catalog() in supabase/schema.sql: the server checks prices and conditions from there.
export const ROOM_ITEMS: RoomItemDef[] = [
  // bedroom
  I('mattress', 'bed', 0),
  I('bed_queen', 'bed', 1200),
  I('bed_canopy', 'bed', 4000, { level: 5 }),
  I('crate_side', 'nightstand', 120),
  I('nightstand_wood', 'nightstand', 350),
  I('nightstand_neon', 'nightstand', 900, { level: 3 }),
  I('poster_movie', 'wall', 350),
  I('map_nyc', 'wall', 800, { achievement: 'adventure' }),
  I('vision_board', 'wall', 1500, { together: 'dream' }),
  I('neon_heart', 'wall', 1800, { achievement: 'romance' }),
  I('blinds', 'curtains', 200),
  I('curtains_velvet', 'curtains', 500),
  I('clothes_rack', 'closet', 400),
  I('wardrobe', 'closet', 1100),
  I('fish_bowl', 'pet', 150),
  I('cat_bed', 'pet', 1500, { level: 4 }),
  // kitchen
  I('kitchenette', 'kitchen', 0),
  I('kitchen_marble', 'kitchen', 2600, { level: 4 }),
  I('fridge_mini', 'fridge', 0),
  I('fridge_retro', 'fridge', 1100),
  I('fridge_steel', 'fridge', 1800),
  I('kettle', 'coffee', 120),
  I('coffee_machine', 'coffee', 450),
  I('espresso_bar', 'coffee', 1300, { level: 3 }),
  I('table_bistro', 'dining', 700),
  I('island_bar', 'dining', 2800, { level: 6 }),
  I('herb_pots', 'greenery', 120),
  I('tree_fig', 'greenery', 900),
  I('neon_open', 'neon', 450),
  I('neon_vv', 'neon', 1200, { achievement: 'ten' }),
  I('aquarium', 'aquarium', 2200, { savings: 10000 }),
  // living room
  I('tv_box', 'tv', 0),
  I('tv_crt', 'tv', 500),
  I('tv_big', 'tv', 3500, { achievement: 'heist' }),
  I('couch_thrift', 'sofa', 600),
  I('sofa_velvet', 'sofa', 2500, { achievement: 'romance' }),
  I('sofa_corner', 'sofa', 3800, { level: 7 }),
  I('rug_neon', 'rug', 400),
  I('rug_persian', 'rug', 1500, { achievement: 'date' }),
  I('table_crate', 'table', 150),
  I('table_glass', 'table', 650),
  I('table_chess', 'table', 800, { together: 'agreed' }),
  I('bulb', 'light', 0),
  I('lamp_lava', 'light', 300),
  I('lamp_arc', 'light', 900),
  I('plant_cactus', 'plant', 150),
  I('plant_monstera', 'plant', 250),
  I('plant_palm', 'plant', 650, { level: 3 }),
  I('bookshelf', 'shelf', 700),
  I('shelf_vinyl', 'shelf', 1300, { level: 5 }),
  I('album_shelf', 'shelf', 1100, { together: 'scrapbook' }),
  // game corner
  I('ping_pong', 'games', 1800),
  I('pool_table', 'games', 4500, { level: 6 }),
  I('pinball', 'arcade', 3500, { level: 7 }),
  I('arcade', 'arcade', 5000, { level: 10 }),
  I('record_player', 'music', 900, { achievement: 'streak3' }),
  I('jukebox', 'music', 3000, { level: 8 }),
  I('bar_cart', 'bar', 800),
  I('home_bar', 'bar', 2400, { level: 5 }),
  I('piggy', 'safe', 200, { savings: 5000 }),
  I('safe_gold', 'safe', 1000, { savings: 25000 }),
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
  const t = tr().room;
  if ('level' in need) return fill(t.needLevel, { n: need.level });
  if ('savings' in need) return fill(t.needSavings, { amt: formatCash(need.savings) });
  if ('together' in need) return fill(t.needUs, { title: achievementTitle(need.together) });
  return fill(t.needAch, { title: achievementTitle(need.achievement) });
}

export function unlockStatus(item: RoomItemDef, world: World, now = Date.now()): { open: boolean; reason?: string } {
  const need = item.need;
  if (!need) return { open: true };
  const ids = playerIds(world);
  let open: boolean;
  if ('level' in need) open = ids.some((id) => playerTotals(world, id, now).level.level >= need.level);
  else if ('savings' in need) open = savingsTotal(world.savings) >= need.savings;
  else if ('together' in need) open = togetherFor(world).some((a) => a.id === need.together && a.unlocked);
  else open = ids.some((id) => achievementsFor(world, id, now).some((a) => a.id === need.achievement && a.unlocked));
  return open ? { open } : { open, reason: needLabel(need) };
}

export function canBuy(item: RoomItemDef, world: World, userId: string, now = Date.now()): { ok: boolean; reason?: string } {
  if (item.starter) return { ok: false, reason: tr().room.alreadyIn };
  if ((world.room ?? []).some((r) => r.item_key === item.key)) return { ok: false, reason: tr().room.alreadyYours };
  const u = unlockStatus(item, world, now);
  if (!u.open) return { ok: false, reason: u.reason };
  if (playerTotals(world, userId, now).cash < item.price) return { ok: false, reason: fill(tr().room.notEnough, { amt: formatCash(item.price) }) };
  return { ok: true };
}
