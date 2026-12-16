import { describe, expect, it } from 'vitest';
import { levelInfo, levelThreshold, missionRewards, rankTitle } from './progression';
import { wantedStars } from './wanted';
import { allowedActions, applyAction, approverOf, dueForReveal, isLocked, rejectReasons, sentBackReason, sweepExpired } from './missionFlow';
import { canAfford, playerTotals, streakFrom, dayKey } from './stats';
import { achievementsFor } from './achievements';
import { dailyChallenges } from './daily';
import { randomIdea } from './ideas';
import { A, B, mkMission, mkMoney, mkWorld } from './fixtures';

const NOW = Date.parse('2026-12-10T12:00:00Z');
const IDS = [A, B];

describe('progression', () => {
  it('thresholds', () => {
    expect(levelThreshold(1)).toBe(0);
    expect(levelThreshold(2)).toBe(100);
    expect(levelThreshold(5)).toBe(1000);
  });
  it('levelInfo', () => {
    expect(levelInfo(0)).toMatchObject({ level: 1, floor: 0, next: 100, progress: 0 });
    expect(levelInfo(150)).toMatchObject({ level: 2, floor: 100, next: 300, progress: 0.25 });
    expect(levelInfo(1000).level).toBe(5);
  });
  it('rank + rewards', () => {
    expect(rankTitle(1)).toBe('Tourist');
    expect(rankTitle(9)).toBe('Street Legend');
    expect(missionRewards(1)).toEqual({ xp: 50, cash: 100 });
    expect(missionRewards(5)).toEqual({ xp: 400, cash: 2000 });
    expect(missionRewards(9)).toEqual({ xp: 400, cash: 2000 });
  });
});

describe('wanted stars', () => {
  const created = '2026-12-10T00:00:00Z';
  const at = (deadline: string) => wantedStars({ deadline, created_at: created, status: 'active' }, NOW);
  it('scales with time left', () => {
    expect(at('2026-12-11T12:00:00Z')).toBe(0); // 75% left
    expect(at('2026-12-10T20:00:00Z')).toBe(1); // 40% left
    expect(at('2026-12-10T12:30:00Z')).toBe(4); // < 1h
    expect(at('2026-12-10T11:00:00Z')).toBe(5); // overdue
  });
  it('no heat when finished or no deadline', () => {
    expect(wantedStars({ deadline: null, created_at: created, status: 'active' }, NOW)).toBe(0);
    expect(wantedStars({ deadline: '2026-12-10T11:00:00Z', created_at: created, status: 'completed' }, NOW)).toBe(0);
  });
});

describe('mission flow', () => {
  it('assignee accepts, creator cancels', () => {
    const m = mkMission();
    expect(allowedActions(m, B, IDS, NOW)).toEqual(['accept', 'decline']);
    expect(allowedActions(m, A, IDS, NOW)).toEqual(['cancel']);
  });
  it('proof required goes to review, creator approves', () => {
    const m = mkMission({ status: 'active', requires_proof: true });
    expect(() => applyAction(m, 'complete', B, NOW)).toThrow(/proof/);
    const p = applyAction(m, 'complete', B, NOW, { proofPath: 'x.jpg' });
    expect(p.status).toBe('review');
    const r = { ...m, ...p };
    expect(allowedActions(r, A, IDS, NOW)).toEqual(['approve', 'reject']);
    expect(allowedActions(r, B, IDS, NOW)).toEqual([]);
    expect(applyAction(r, 'approve', A, NOW).status).toBe('completed');
  });
  it('no proof completes directly', () => {
    const p = applyAction(mkMission({ status: 'active' }), 'complete', B, NOW);
    expect(p.status).toBe('completed');
    expect(p.completed_at).toBe(new Date(NOW).toISOString());
  });
  it('co-op: approver is whoever did not submit', () => {
    const m = mkMission({ assignee: null, status: 'review', submitted_by: A, created_by: A });
    expect(approverOf(m, IDS)).toBe(B);
    expect(approverOf({ ...m, submitted_by: B }, IDS)).toBe(A);
    expect(allowedActions(mkMission({ assignee: null, status: 'active' }), A, IDS, NOW)).toContain('complete');
  });
  it('secret missions stay locked until unlocked', () => {
    const m = mkMission({ is_secret: true, status: 'active', lat: 1, lng: 1 });
    expect(isLocked(m, B, NOW)).toBe(true);
    expect(isLocked(m, A, NOW)).toBe(false);
    expect(allowedActions(m, B, IDS, NOW)).toEqual([]);
    // the reveal time passing does not open it on the phone: the server reveals it, the app asks once it is due
    const timed = { ...m, unlock_at: '2026-12-10T11:00:00Z' };
    expect(isLocked(timed, B, NOW)).toBe(true);
    expect(dueForReveal(timed, B, IDS, NOW)).toBe(true);
    expect(dueForReveal({ ...m, unlock_at: '2026-12-10T13:00:00Z' }, B, IDS, NOW)).toBe(false);
    expect(dueForReveal(timed, A, IDS, NOW)).toBe(false); // the author already sees it
    expect(isLocked({ ...m, unlocked_at: '2026-12-10T11:00:00Z' }, B, NOW)).toBe(false);
    // accepting never sets unlocked_at from the phone (the server does that for no-condition secrets)
    expect(applyAction(mkMission({ is_secret: true }), 'accept', B, NOW).unlocked_at).toBeUndefined();
  });
  it('sweepExpired fails overdue unfinished missions only', () => {
    const ms = [
      mkMission({ id: 'late', status: 'active', deadline: '2026-12-09T00:00:00Z' }),
      mkMission({ id: 'review', status: 'review', deadline: '2026-12-09T00:00:00Z' }),
      mkMission({ id: 'future', status: 'offered', deadline: '2026-12-11T00:00:00Z' }),
    ];
    expect(sweepExpired(ms, NOW)).toEqual([{ id: 'late', patch: { status: 'failed' } }]);
  });
});

describe('stats', () => {
  const world = mkWorld({
    missions: [
      mkMission({ status: 'completed', completed_at: '2026-12-10T09:00:00Z', xp_reward: 100, cash_reward: 250, submitted_by: B, proof_path: 'p.jpg', category: 'romance' }),
      mkMission({ status: 'completed', assignee: null, xp_reward: 400, cash_reward: 2000, completed_at: '2026-12-09T09:00:00Z' }),
      mkMission({ status: 'failed' }),
    ],
    dailies: [{ id: 'd', crew_id: 'c1', user_id: B, day: '2026-12-08', challenge_key: 'x', xp: 40, cash: 50, proof_path: null, created_at: '' }],
    purchases: [{ id: 'p', crew_id: 'c1', item_id: null, buyer: B, seller: A, title: 't', price: 300, status: 'owned', created_at: '', redeemed_at: null }],
  });
  it('derives xp, cash and counts', () => {
    const b = playerTotals(world, B, NOW);
    expect(b.xp).toBe(540);
    expect(b.cash).toBe(2000);
    expect(b.completed).toBe(2);
    expect(b.failed).toBe(1);
    expect(b.proofs).toBe(1);
    expect(b.coop).toBe(1);
    expect(b.byCategory.romance).toBe(1);
    const a = playerTotals(world, A, NOW);
    expect(a.xp).toBe(400 + 15); // co-op reward + director bonus for the solo mission
    expect(a.sent).toBe(0); // the fixture's missions were never accepted: see 'a mission counts as sent…'
  });
  it('canAfford refuses when cash is short', () => {
    expect(canAfford(world, B, 2000)).toBe(true);
    expect(canAfford(world, B, 2001)).toBe(false);
  });
  it('streak counts consecutive days back from today or yesterday', () => {
    const now = new Date(2026, 11, 10, 12).getTime();
    const d = (day: number) => dayKey(new Date(2026, 11, day, 12));
    expect(streakFrom(new Set([d(10), d(9), d(8)]), now)).toBe(3);
    expect(streakFrom(new Set([d(9), d(8)]), now)).toBe(2);
    expect(streakFrom(new Set([d(8)]), now)).toBe(0);
  });
  it('achievements unlock from history', () => {
    const list = achievementsFor(world, B, NOW);
    expect(list.find((a) => a.id === 'first')?.unlocked).toBe(true);
    expect(list.find((a) => a.id === 'spender')?.unlocked).toBe(true);
    expect(list.find((a) => a.id === 'ten')).toMatchObject({ progress: 2, unlocked: false });
  });
});

describe('daily + ideas', () => {
  it('deterministic, three distinct', () => {
    const a = dailyChallenges(A, '2026-12-10');
    expect(a).toHaveLength(3);
    expect(new Set(a.map((c) => c.key)).size).toBe(3);
    expect(dailyChallenges(A, '2026-12-10')).toEqual(a);
    expect(dailyChallenges(A, '2026-12-11')).not.toEqual(a);
  });
  it('random idea respects category', () => {
    expect(randomIdea('heist', () => 0.5).category).toBe('heist');
  });
});

describe('achievements the server can confirm', () => {
  const NOON = new Date(2026, 11, 15, 12).getTime();
  it('a mission counts as sent once the partner accepted it', () => {
    const w = mkWorld({
      missions: [
        mkMission({ status: 'offered', accepted_at: null }),
        mkMission({ status: 'declined', accepted_at: null }),
        mkMission({ status: 'active', accepted_at: '2026-12-14T10:00:00Z' }),
        mkMission({ status: 'completed', accepted_at: '2026-12-13T10:00:00Z', completed_at: '2026-12-13T12:00:00Z' }),
      ],
    });
    expect(playerTotals(w, A, NOON).sent).toBe(2);
  });
  it('money days are the days you actually logged, not the dates you typed', () => {
    const w = mkWorld({
      money: [
        mkMoney({ user_id: A, day: '2026-11-01', created_at: '2026-12-15T15:00:00Z' }),
        mkMoney({ user_id: A, day: '2026-11-02', created_at: '2026-12-15T15:01:00Z' }),
        mkMoney({ user_id: A, day: '2026-12-14', created_at: '2026-12-14T15:00:00Z' }),
      ],
    });
    expect(playerTotals(w, A, NOON).moneyDays).toBe(2);
  });
  it('dailies claimed in one sitting make a one-day streak', () => {
    const at = '2026-12-15T15:00:00Z';
    const d = (day: string, key: string) => ({ id: day + key, crew_id: 'c1', user_id: A, day, challenge_key: key, xp: 30, cash: 50, proof_path: null, created_at: at });
    const w = mkWorld({ dailies: [d('2026-12-14', 'a'), d('2026-12-15', 'b'), d('2026-12-16', 'c')] });
    expect(playerTotals(w, A, NOON).streak).toBe(1);
  });
});

describe('proof sent back', () => {
  const reviewed = () => mkMission({ created_by: A, assignee: B, status: 'review', requires_proof: true, submitted_by: B, submitted_at: '2026-12-10T10:00:00Z', proof_path: 'p/1.jpg', proof_note: 'Done!' });
  it('carries the reason the approver gave', () => {
    const m = { ...reviewed(), ...applyAction(reviewed(), 'reject', A, NOW, { note: 'Both of us in the photo' }) };
    expect(sentBackReason(m)).toBe('Both of us in the photo');
  });
  it('is nothing for a mission that was never sent back', () => {
    expect(sentBackReason(mkMission({ status: 'active' }))).toBeNull();
    expect(sentBackReason(reviewed())).toBeNull();
  });
  it('offers ready-made reasons', () => expect(rejectReasons().length).toBeGreaterThanOrEqual(3));
  it('offers them in the reader\'s language', async () => {
    const { setLang } = await import('../i18n');
    await setLang('ru');
    expect(rejectReasons()[0]).toBe('Слишком тёмное фото');
    await setLang('en');
    expect(rejectReasons()[0]).toBe('Photo is too dark');
  });
});
