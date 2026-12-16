import { describe, expect, it } from 'vitest';
import { activityPushText, isQuiet, shouldPush, type Prefs } from './activityPush';

const P: Prefs = { off: [], quiet: true, quiet_from: 23, quiet_to: 8, quiet_important: false, preview: 'safe' };
// 2026-12-16 at 23:00, 07:59 and 08:00 in Tokyo (UTC+9)
const tokyo = (hhmm: string) => new Date(`2026-12-16T${hhmm}:00+09:00`);

describe('quiet hours, in the recipient’s own time zone', () => {
  it('23 → 8 wraps past midnight', () => {
    expect(isQuiet(P, tokyo('23:00'), 'Asia/Tokyo')).toBe(true);
    expect(isQuiet(P, tokyo('07:59'), 'Asia/Tokyo')).toBe(true);
    expect(isQuiet(P, tokyo('08:00'), 'Asia/Tokyo')).toBe(false);
    expect(isQuiet(P, tokyo('22:59'), 'Asia/Tokyo')).toBe(false);
  });
  it('the same moment is not quiet in New York', () => {
    expect(isQuiet(P, tokyo('07:59'), 'America/New_York')).toBe(false); // 17:59 there
  });
  it('off means never quiet', () => {
    expect(isQuiet({ ...P, quiet: false }, tokyo('03:00'), 'Asia/Tokyo')).toBe(false);
  });
});

describe('what gets a push', () => {
  const day = tokyo('12:00'), night = tokyo('03:00'), tz = 'Asia/Tokyo';
  it('minor lines stay in the feed', () => expect(shouldPush(P, 'minor', 'plans', day, tz)).toBe(false));
  it('a category switched off stays quiet', () => expect(shouldPush({ ...P, off: ['money'] }, 'regular', 'money', day, tz)).toBe(false));
  it('quiet hours hold regular and important', () => {
    expect(shouldPush(P, 'regular', 'plans', night, tz)).toBe(false);
    expect(shouldPush(P, 'important', 'plans', night, tz)).toBe(false);
  });
  it('important can pass quiet hours when asked', () => expect(shouldPush({ ...P, quiet_important: true }, 'important', 'plans', night, tz)).toBe(true));
  it('daytime regular goes out', () => expect(shouldPush(P, 'regular', 'plans', day, tz)).toBe(true));
});

describe('the lock screen', () => {
  const savings = { kind: 'savings.updated', data: { balance: 8200, delta: 400 }, actorName: 'Aislinn', count: 1 };
  it('safe never shows an amount, in any language', () => {
    for (const lang of ['en', 'uk', 'ru'] as const) {
      const t = activityPushText(lang, 'safe', savings);
      expect(t.title + t.body).not.toMatch(/\$|8[\s,.\u00a0\u202f]?200|400/);
      expect(t.title + t.body).toContain('Aislinn');
    }
  });
  it('full shows the amount and the change', () => {
    const t = activityPushText('en', 'full', savings);
    expect(t.body).toContain('$8,200');
    expect(t.body).toContain('+$400');
  });
  it('hidden says only that something is new', () => {
    const a = activityPushText('ru', 'hidden', savings);
    const b = activityPushText('ru', 'hidden', { kind: 'date.invited', data: { title: 'Ужин' }, actorName: 'Давид', count: 1 });
    expect(a).toEqual(b);
    expect(a.title).toBe('VICE VERSA');
    expect(a.body).not.toContain('Давид');
  });
  it('every kind has a text in every language and mode', () => {
    const kinds = ['plan.added', 'plan.moved', 'plan.edited', 'plan.cancelled', 'date.invited', 'date.yes', 'date.no', 'savings.updated',
      'goal.added', 'goal.done', 'goal.moved', 'bill.added', 'future.added', 'future.done', 'future.edited', 'decision.added',
      'decision.answered', 'decision.revealed', 'decision.made', 'task.assigned', 'task.done', 'memory.added', 'memory.edited', 'safehouse.added', 'mission.new', 'game.invited'];
    for (const lang of ['en', 'uk', 'ru'] as const) for (const preview of ['full', 'safe'] as const) for (const kind of kinds) {
      const t = activityPushText(lang, preview, { kind, data: { title: 'X', day: '2026-12-20', amount: 50, target: 900, game: 'pool' }, actorName: 'Sam', count: 1 });
      expect(t.body.length, `${lang} ${preview} ${kind}`).toBeGreaterThan(3);
      expect(t.body).not.toContain('undefined');
    }
  });
  it('repeats say how many', () => {
    expect(activityPushText('en', 'full', { kind: 'plan.edited', data: { title: 'Dinner' }, actorName: 'Sam', count: 3 }).body).toContain('3');
  });
});
