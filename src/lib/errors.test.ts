import { describe, expect, it } from 'vitest';
import { friendlyError, isNetworkError } from './errors';

describe('friendlyError', () => {
  it('turns a dropped connection into a plain instruction, whatever the browser calls it', () => {
    for (const m of ['Failed to fetch', 'Load failed', 'NetworkError when attempting to fetch resource.', 'TypeError: Failed to fetch']) {
      expect(friendlyError(new TypeError(m))).toBe('No connection. Check your internet and try again.');
      expect(isNetworkError(new TypeError(m))).toBe(true);
    }
  });
  it('keeps the messages the server wrote for people', () => {
    expect(friendlyError(new Error('Not enough mission cash yet'))).toBe('Not enough mission cash yet');
    expect(friendlyError({ message: 'That move is not available any more', code: 'P0001' })).toBe('That move is not available any more');
    // our rules refuse with the "not allowed" code too, and still speak for themselves
    expect(friendlyError({ message: 'That move is not available any more', code: '42501' })).toBe('That move is not available any more');
    expect(friendlyError({ message: 'Still classified', code: '42501' })).toBe('Still classified');
  });
  it('explains sign-in problems', () => {
    expect(friendlyError(new Error('Invalid login credentials'))).toBe('Wrong email or password.');
    expect(friendlyError(new Error('User already registered'))).toBe('That email already has a player. Sign in instead.');
    expect(friendlyError(new Error('Email not confirmed'))).toBe('Confirm your email first: open the link we sent you.');
    expect(friendlyError(new Error('email rate limit exceeded'))).toBe('Too many tries. Wait a minute and try again.');
    expect(friendlyError(new Error('JWT expired'))).toBe('Your session expired. Sign in again.');
  });
  it('explains the closed beta, without saying whether a code exists', () => {
    // a sign-up the database refused: the auth server hides the reason
    expect(friendlyError(new Error('Database error saving new user'))).toMatch(/^That invite code doesn’t work, or the beta is full/);
    expect(friendlyError({ message: 'invite_required', code: '42501' })).toMatch(/^That invite code doesn’t work/);
    expect(friendlyError({ message: 'beta_full', code: '42501' })).toBe('The beta is full for now. We’ll write when there is room.');
  });
  it('never shows database internals', () => {
    expect(friendlyError({ message: 'new row violates row-level security policy for table "missions"', code: '42501' })).toBe("That isn't yours to change.");
    expect(friendlyError({ message: 'permission denied for function buy_item', code: '42501' })).toBe("That isn't yours to change.");
    expect(friendlyError({ message: 'duplicate key value violates unique constraint "gifts_pkey"', code: '23505' })).toBe('That is already saved.');
    expect(friendlyError({ message: 'value too long for type character varying(60)', code: '22001' })).toBe('That is too long. Shorten it and try again.');
    expect(friendlyError({ message: 'insert or update on table "x" violates foreign key constraint "y"', code: '23503' })).toBe('That was just changed on the other phone. Try again in a moment.');
    expect(friendlyError({ message: 'syntax error at or near "select"', code: '42601' })).toBe('Something went wrong. Try again.');
  });
  it('has something to say about nothing', () => {
    expect(friendlyError(undefined)).toBe('Something went wrong. Try again.');
    expect(friendlyError('plain string')).toBe('plain string');
  });
});

describe('errors in the person’s language', () => {
  it('translates the server’s sentences and the plumbing, and keeps unknown sentences as written', async () => {
    const { setLang } = await import('../i18n');
    await setLang('ru');
    expect(friendlyError({ message: 'Not enough mission cash yet', code: 'P0001' })).toBe('Пока не хватает денег за миссии');
    expect(friendlyError(new TypeError('Failed to fetch'))).toBe('Нет связи. Проверь интернет и попробуй ещё раз.');
    expect(friendlyError({ message: 'Invalid login credentials' })).toBe('Неверная почта или пароль.');
    expect(friendlyError({ message: 'A brand new server rule', code: 'P0001' })).toBe('A brand new server rule');
    await setLang('uk');
    expect(friendlyError({ message: "It's not your turn", code: '42501' })).toBe('Зараз не твій хід');
    await setLang('en');
  });

  it('every sentence the database can raise has a translation (add new ones to errors.server)', async () => {
    const schema = (await import('../../supabase/schema.sql?raw')).default as string;
    const { en } = await import('../i18n/en');
    const raised = [...schema.matchAll(/raise exception '((?:[^']|'')*)'/g)].map((m) => m[1].replace(/''/g, "'"));
    expect(new Set(raised).size).toBeGreaterThan(50);
    const missing = [...new Set(raised)].filter((s) => !(s in en.errors.server));
    expect(missing).toEqual([]);
  });
});

describe('demo refusals speak the same languages as the server', () => {
  it('every game refusal the demo raises has a translation', async () => {
    const { default: src } = await import('../arcade/matchLogic.ts?raw');
    const { en } = await import('../i18n/en');
    const msgs = [...src.matchAll(/err\('([^']+)'\)/g)].map((m) => m[1].replace(/’/g, "'"));
    expect(msgs.length).toBeGreaterThan(10);
    const server = en.errors.server as Record<string, string>;
    expect(msgs.filter((m) => !(m in server))).toEqual([]);
  });
  it('a curly apostrophe finds the same translation', async () => {
    const { setLang } = await import('../i18n');
    await setLang('ru');
    expect(friendlyError(new Error('It’s not your turn'))).not.toBe('It’s not your turn');
    await setLang('en');
  });
});
