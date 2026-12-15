import { describe, expect, it } from 'vitest';
import { A, B, mkMission, mkWorld } from './fixtures';
import { canEditGift, giftFor, giftState, newlyUnlockedGifts } from './gifts';
import type { Gift } from './types';

const gift = (p: Partial<Gift> = {}): Gift => ({
  id: 'g1', crew_id: 'c1', giver: A, recipient: B, achievement_id: 'ten', text: 'Dinner anywhere',
  surprise: false, unlocked_at: null, redeemed_at: null, created_at: '2026-12-01T00:00:00Z', ...p,
});
const tenDone = () => Array.from({ length: 10 }, () =>
  mkMission({ assignee: B, status: 'completed', completed_at: '2026-12-02T10:00:00Z' }));

describe('gifts', () => {
  it('is waiting until the recipient unlocks the achievement', () => {
    expect(giftState(gift(), mkWorld({ missions: tenDone().slice(0, 9) }))).toBe('waiting');
  });
  it('unlocks when the recipient completes 10 missions', () => {
    expect(giftState(gift(), mkWorld({ missions: tenDone() }))).toBe('unlocked');
  });
  it('stays unlocked once recorded, even if the achievement relocks (a broken streak)', () => {
    expect(giftState(gift({ achievement_id: 'streak7', unlocked_at: '2026-12-03T00:00:00Z' }), mkWorld())).toBe('unlocked');
  });
  it('can be edited only while waiting, not after it unlocked and its achievement relocked', () => {
    const w = mkWorld();
    expect(canEditGift(undefined, w)).toBe(true);
    expect(canEditGift(gift({ achievement_id: 'streak7' }), w)).toBe(true);
    expect(canEditGift(gift({ achievement_id: 'streak7', unlocked_at: '2026-12-03T00:00:00Z' }), w)).toBe(false);
    expect(canEditGift(gift({ achievement_id: 'streak7', unlocked_at: '2026-12-03T00:00:00Z', redeemed_at: '2026-12-04T00:00:00Z' }), w)).toBe(false);
  });
  it('is redeemed once cashed in', () => {
    expect(giftState(gift({ unlocked_at: 'x', redeemed_at: '2026-12-04T00:00:00Z' }), mkWorld())).toBe('redeemed');
  });
  it('lists only the recipient’s gifts that unlocked and are not recorded yet', () => {
    const w = mkWorld({
      missions: tenDone(),
      gifts: [gift(), gift({ id: 'g2', achievement_id: 'first', unlocked_at: 'x' }), gift({ id: 'g3', recipient: A, giver: B })],
    });
    expect(newlyUnlockedGifts(w, B).map((g) => g.id)).toEqual(['g1']);
    expect(newlyUnlockedGifts(w, A)).toEqual([]);
  });
  it('finds the gift for a recipient and achievement', () => {
    const w = mkWorld({ gifts: [gift()] });
    expect(giftFor(w, B, 'ten')?.id).toBe('g1');
    expect(giftFor(w, A, 'ten')).toBeUndefined();
  });
});
