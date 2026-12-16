import { describe, expect, it } from 'vitest';
import { ROOM_ITEMS, SLOTS, itemByKey, roomLayout, unlockStatus, canBuy } from './room';
import { playerTotals } from './stats';
import { A, B, mkMission, mkWorld } from './fixtures';
import type { RoomItem, SavingsSnapshot } from './types';

const owned = (item_key: string, p: Partial<RoomItem> = {}): RoomItem => ({
  id: 'r-' + item_key, crew_id: 'c', item_key, bought_by: A, price: itemByKey(item_key)!.price, placed: true,
  created_at: '2026-12-01T00:00:00Z', ...p,
});
const paid = (n: number, who = A) => Array.from({ length: n }, (_, i) => mkMission({
  id: `m${who}${i}`, created_by: who === A ? B : A, assignee: who, status: 'completed', difficulty: 5, cash_reward: 2000, xp_reward: 300,
  completed_at: '2026-12-01T12:00:00Z',
}));
const snap = (balance: number): SavingsSnapshot => ({ id: 's', crew_id: 'c', user_id: A, owner: null, day: '2026-12-01', balance, note: '', created_at: '2026-12-01T00:00:00Z' });

describe('the safehouse catalog', () => {
  it('has unique keys, every item in a known slot', () => {
    expect(new Set(ROOM_ITEMS.map((i) => i.key)).size).toBe(ROOM_ITEMS.length);
    for (const i of ROOM_ITEMS) expect(SLOTS).toContain(i.slot);
  });
  it('has at least a dozen things to buy', () => expect(ROOM_ITEMS.filter((i) => i.price > 0).length).toBeGreaterThanOrEqual(12));
  it('starter pieces are free and there is at most one per slot', () => {
    const starters = ROOM_ITEMS.filter((i) => i.starter);
    for (const s of starters) expect(s.price).toBe(0);
    expect(new Set(starters.map((s) => s.slot)).size).toBe(starters.length);
  });
});

describe('what stands in the room', () => {
  it('an empty room has only the starter pieces', () => {
    const r = roomLayout(mkWorld());
    expect(r.bed?.key).toBe('mattress');
    expect(r.sofa).toBeNull();
  });
  it('a placed purchase replaces the starter piece', () => {
    expect(roomLayout(mkWorld({ room: [owned('bed_queen')] })).bed?.key).toBe('bed_queen');
  });
  it('a piece put away leaves the starter piece (or nothing)', () => {
    const r = roomLayout(mkWorld({ room: [owned('bed_queen', { placed: false }), owned('couch_thrift', { placed: false })] }));
    expect(r.bed?.key).toBe('mattress');
    expect(r.sofa).toBeNull();
  });
});

describe('unlocking', () => {
  it('an item with no condition is open', () => expect(unlockStatus(itemByKey('couch_thrift')!, mkWorld()).open).toBe(true));
  it('a level item opens when either of you reaches the level', () => {
    const item = itemByKey('bed_canopy')!;
    expect(unlockStatus(item, mkWorld()).open).toBe(false);
    expect(unlockStatus(item, mkWorld()).reason).toMatch(/level 5/i);
    expect(unlockStatus(item, mkWorld({ missions: paid(4, B) })).open).toBe(true); // 1200 XP is level 5
  });
  it('an achievement item opens with the achievement of either of you', () => {
    const item = itemByKey('sofa_velvet')!;
    expect(unlockStatus(item, mkWorld()).reason).toMatch(/Hopeless Romantic/);
    const romance = Array.from({ length: 5 }, (_, i) => mkMission({ id: 'r' + i, created_by: A, assignee: B, category: 'romance', status: 'completed', completed_at: '2026-12-01T12:00:00Z' }));
    expect(unlockStatus(item, mkWorld({ missions: romance })).open).toBe(true);
  });
  it('a savings item opens at the savings total', () => {
    const item = itemByKey('piggy')!;
    expect(unlockStatus(item, mkWorld({ savings: [snap(4999)] })).open).toBe(false);
    expect(unlockStatus(item, mkWorld({ savings: [snap(5000)] })).open).toBe(true);
  });
});

describe('paying for it', () => {
  it('your purchases come out of your mission cash', () => {
    const w = mkWorld({ missions: paid(1), room: [owned('couch_thrift', { price: 600 })] });
    expect(playerTotals(w, A).cash).toBe(2000 - 600);
    expect(playerTotals(w, B).cash).toBe(0);
  });
  it('you can buy what is open, affordable and not yet in the room', () => {
    const rich = mkWorld({ missions: paid(1) });
    expect(canBuy(itemByKey('couch_thrift')!, rich, A).ok).toBe(true);
    expect(canBuy(itemByKey('couch_thrift')!, mkWorld(), A).reason).toMatch(/cash/i);
    expect(canBuy(itemByKey('couch_thrift')!, mkWorld({ missions: paid(1), room: [owned('couch_thrift')] }), A).reason).toMatch(/already/i);
    expect(canBuy(itemByKey('arcade')!, mkWorld({ missions: paid(3) }), A).reason).toMatch(/level 10/i);
  });
});

describe('the server catalog', () => {
  it('matches the app catalog item for item', async () => {
    const sql: string = (await import('../../supabase/schema.sql?raw')).default;
    const body = sql.slice(sql.indexOf('function public.room_catalog()'), sql.indexOf('$$;', sql.indexOf('function public.room_catalog()')));
    const rows = [...body.matchAll(/\('([a-z_]+)', '([a-z]+)', (\d+), (null(?:::text)?|'[a-z0-9:_]+')\)/g)]
      .map((m) => `${m[1]} ${m[2]} ${m[3]} ${m[4].startsWith('null') ? '-' : m[4].slice(1, -1)}`);
    const need = (n?: import('./room').Need) => !n ? '-' : 'level' in n ? `level:${n.level}` : 'savings' in n ? `savings:${n.savings}` : 'together' in n ? `us:${n.together}` : `ach:${n.achievement}`;
    expect(rows).toEqual(ROOM_ITEMS.map((i) => `${i.key} ${i.slot} ${i.price} ${need(i.need)}`));
  });
});

describe('room items in the reader\'s language', () => {
  it('names, blurbs, slots and reasons follow the language', async () => {
    const { setLang } = await import('../i18n');
    const { slotName, needLabel } = await import('./room');
    expect(itemByKey('piggy')!.blurb).toBe('Your first $5,000 saved.');
    await setLang('ru');
    expect(itemByKey('record_player')!.name).toBe('Проигрыватель');
    expect(itemByKey('piggy')!.blurb).toBe('Ваши первые 5 000 $ накоплений.');
    expect(slotName('wall')).toBe('Стена спальни');
    expect(needLabel({ level: 5 })).toBe('Достигни уровня 5');
    await setLang('en');
    expect(itemByKey('record_player')!.name).toBe('Record player');
  });
});
