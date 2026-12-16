import { describe, expect, it } from 'vitest';
import { activityPushText, activityUrl, chatMuted, isQuiet, shouldPush, type Prefs } from './activityPush';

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

describe('chat push', () => {
  const now = new Date('2026-12-16T15:00:00Z');
  const line = (count: number, data: Record<string, unknown>) => ({ kind: 'chat.message', data, actorName: 'Aislinn', count });
  const long = 'x'.repeat(150);

  it('stays quiet while the chat is open on the recipient’s phone', () => {
    expect(chatMuted('2026-12-16T15:00:30Z', now)).toBe(true);
    expect(chatMuted('2026-12-16T14:59:59Z', now)).toBe(false);
    expect(chatMuted(null, now)).toBe(false);
  });

  it('safe never shows what was written', () => {
    for (const lang of ['en', 'uk', 'ru'] as const) {
      for (const n of [1, 3]) {
        const t = activityPushText(lang, 'safe', line(n, { text: 'meet me at the secret bar', media_kind: null, card_type: null }));
        expect(t.title).toBe('Aislinn');
        expect(t.body).not.toContain('secret');
      }
    }
    expect(activityPushText('en', 'safe', line(1, { text: 'hi' })).body).toBe('New message');
    expect(activityPushText('en', 'safe', line(3, { text: 'hi' })).body).toBe('3 new messages');
    expect(activityPushText('uk', 'safe', line(1, { text: 'hi' })).body).toBe('Нове повідомлення');
  });

  it('full shows the text, cut at 100 characters', () => {
    const t = activityPushText('en', 'full', line(1, { text: long, media_kind: null, card_type: null }));
    expect(t.body).toBe('x'.repeat(100));
    expect(activityPushText('en', 'full', line(3, { text: 'see you' })).body).toBe('3 new messages: see you');
  });

  it('full names a photo, a GIF or a card when there is no text', () => {
    expect(activityPushText('en', 'full', line(1, { text: '', media_kind: 'photo' })).body).toBe('📷 Photo');
    expect(activityPushText('ru', 'full', line(1, { text: '', media_kind: 'gif' })).body).toBe('GIF');
    expect(activityPushText('ru', 'full', line(1, { text: '', card_type: 'plan' })).body).toBe('📅 План');
  });

  it('counts in Russian and Ukrainian plurals', () => {
    expect(activityPushText('ru', 'safe', line(5, {})).body).toBe('5 новых сообщений');
    expect(activityPushText('ru', 'safe', line(3, {})).body).toBe('3 новых сообщения');
    expect(activityPushText('ru', 'safe', line(21, {})).body).toBe('21 новое сообщение');
    expect(activityPushText('uk', 'safe', line(5, {})).body).toBe('5 нових повідомлень');
    expect(activityPushText('uk', 'safe', line(2, {})).body).toBe('2 нові повідомлення');
  });

  it('hidden is hidden for the chat too', () => {
    expect(activityPushText('en', 'hidden', line(2, { text: 'hi' }))).toEqual({ title: 'VICE VERSA', body: 'Something new' });
  });

  it('opens the chat', () => {
    expect(activityUrl('chat_messages', 'abc')).toBe('/?chat');
  });
});
