import { describe, expect, it } from 'vitest';
import { A, B, mkMission, mkWorld } from './fixtures';
import { collectChat, exportMine, guardLocation, isTimeZone, levelOf, roundApprox, roundCity } from './privacy';
import type { ChatMessage } from './types';

describe('location levels', () => {
  it('reads the level, and falls back to the old switch for older data', () => {
    expect(levelOf({ location_level: 'approx', share_location: true })).toBe('approx');
    expect(levelOf({ share_location: true })).toBe('precise');
    expect(levelOf({ share_location: false })).toBe('city');
  });

  it('rounds an approximate point to the ~2 km grid the server uses', () => {
    expect(roundApprox({ lat: 40.74113, lng: -73.98972 })).toEqual({ lat: 40.74, lng: -73.98 });
    expect(roundApprox({ lat: 40.759, lng: -73.971 })).toEqual({ lat: 40.76, lng: -73.98 });
    const once = roundApprox({ lat: 50.4501, lng: 30.5234 });
    expect(roundApprox(once)).toEqual(once);
  });

  it('rounds a city point to ~1 km', () => {
    expect(roundCity({ lat: 50.4501234, lng: 30.5234567 })).toEqual({ lat: 50.45, lng: 30.52 });
  });
});

describe('time zones', () => {
  it('accepts IANA names and refuses junk', () => {
    expect(isTimeZone('America/New_York')).toBe(true);
    expect(isTimeZone('America/Argentina/Buenos_Aires')).toBe(true);
    expect(isTimeZone('Etc/GMT+5')).toBe(true);
    expect(isTimeZone('not a zone; drop')).toBe(false);
    expect(isTimeZone('Mars/Olympus_Mons')).toBe(false); // well-formed but unknown
    expect(isTimeZone('')).toBe(false);
  });
});

describe('download my data', () => {
  it('holds my full profile and the couple\'s shared records, but only the name of my partner', () => {
    const w = mkWorld({ missions: [mkMission({ title: 'Breakfast' })] });
    w.profiles[0] = { ...w.profiles[0], lat: 40.7, lng: -74, city: 'New York' };
    w.profiles[1] = { ...w.profiles[1], lat: 50.45, lng: 30.52, city: 'Kyiv' };
    const out = exportMine(w, A, new Date('2026-12-16T12:00:00Z')) as Record<string, unknown>;
    expect(out.exported_at).toBe('2026-12-16T12:00:00.000Z');
    expect((out.me as { id: string; lat: number }).id).toBe(A);
    expect((out.me as { lat: number }).lat).toBe(40.7);
    expect(out.partner).toEqual({ id: B, name: 'Sam' });
    expect(JSON.stringify(out)).not.toContain('Kyiv');
    expect((out.missions as { title: string }[])[0].title).toBe('Breakfast');
    for (const k of ['crew', 'money', 'savings', 'places', 'events', 'gifts', 'shop', 'purchases', 'room', 'games', 'dailies',
      'money_categories', 'budgets', 'recurring', 'savings_goals', 'goal_moves', 'tasks', 'task_lists', 'future_goals', 'decisions', 'decision_options', 'memories']) {
      expect(out).toHaveProperty(k);
    }
  });

  it('includes my answers to our decisions, not my partner\'s (even once both are in)', () => {
    const answer = (user_id: string) => ({ id: 'a-' + user_id, crew_id: 'c1', decision_id: 'd1', user_id, scores: {}, priorities: 'P-' + user_id, concerns: '', compromise: '',
      max_cost: null, submitted_at: '2026-12-01T00:00:00Z', created_at: '', updated_at: '' });
    const out = exportMine(mkWorld({ decisionAnswers: [answer(A), answer(B)] }), A) as { decision_answers: { user_id: string }[] };
    expect(out.decision_answers.map((a) => a.user_id)).toEqual([A]);
  });
});

describe('my chat in the download', () => {
  const msg = (id: string, sender: string | null, at: string): ChatMessage => ({ id, crew_id: 'c1', sender, body: id, media: null, media_kind: null, media_w: null, media_h: null,
    reply_to: null, card_type: null, card_id: null, system: null, client_id: null, created_at: at, edited_at: null, deleted_at: null });
  it('holds the messages I wrote, not my partner\'s', () => {
    const chat = [msg('m1', A, '2026-12-01T10:00:00Z'), msg('m2', B, '2026-12-01T10:01:00Z'), msg('m3', A, '2026-12-01T10:02:00Z')];
    const out = exportMine(mkWorld({}), A, new Date(), chat) as { chat_messages: ChatMessage[] };
    expect(out.chat_messages.map((m) => m.id)).toEqual(['m1', 'm3']);
    expect((exportMine(mkWorld({}), A) as { chat_messages: ChatMessage[] }).chat_messages).toEqual([]);
  });
  it('reads the whole conversation page by page, oldest first', async () => {
    const all = Array.from({ length: 7 }, (_, i) => msg('m' + i, A, `2026-12-01T10:0${i}:00Z`));
    const asked: (string | undefined)[] = [];
    const page = async (before?: string, limit = 3) => {
      asked.push(before);
      const older = all.filter((m) => !before || m.created_at < before);
      return { messages: older.slice(-limit) };
    };
    const got = await collectChat(page, 3);
    expect(got.map((m) => m.id)).toEqual(all.map((m) => m.id));
    expect(asked).toEqual([undefined, all[4].created_at, all[1].created_at]);
  });
});

describe('the same location rules the server applies', () => {
  const base = { share_location: false, location_level: 'city' as const, lat: null, lng: null, location_at: null };
  it('city keeps no point, approx is rounded, precise is kept', () => {
    expect(guardLocation({ ...base, lat: 40.7411, lng: -73.9897, location_at: 'x' }, base)).toMatchObject({ lat: null, lng: null, location_at: null, share_location: false });
    expect(guardLocation({ ...base, location_level: 'approx', lat: 40.74113, lng: -73.98972 }, base)).toMatchObject({ lat: 40.74, lng: -73.98, share_location: true });
    expect(guardLocation({ ...base, location_level: 'precise', lat: 40.74113, lng: -73.98972 }, base)).toMatchObject({ lat: 40.74113, share_location: true });
  });
  it('an old app flipping only the switch picks precise or city', () => {
    expect(guardLocation({ ...base, share_location: true }, base).location_level).toBe('precise');
    const on = { ...base, share_location: true, location_level: 'precise' as const };
    expect(guardLocation({ ...on, share_location: false }, on).location_level).toBe('city');
  });
});
