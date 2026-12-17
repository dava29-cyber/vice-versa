import { beforeEach, describe, expect, it } from 'vitest';
import { linkParts } from './text';
import { DEFAULT_LOOK, parseLook, randomLook, V_PRESETS, SKINS, HAIRS } from '../art/vAvatar';
import { calledV } from './call';
import { createVDemo } from './demo';

// the demo keeps V in localStorage: a small stand-in for node
const store = new Map<string, string>();
Object.assign(globalThis, {
  localStorage: { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v), removeItem: (k: string) => store.delete(k) },
  window: { addEventListener: () => {} },
});

const D = 'demo-david', A = 'demo-aislinn', CREW = 'crew-1';
let who = D;
const vb = createVDemo({ me: () => who, crewId: () => CREW, members: () => [D, A] });
const as = <T,>(p: string, f: () => Promise<T>) => { who = p; return f(); };
const noSignal = () => new AbortController().signal;

describe('the look', () => {
  it('a saved look is checked: unknown parts fall back, the name is one short line', () => {
    const { preset: _p, ...bare } = DEFAULT_LOOK; void _p;
    expect(parseLook(null)).toEqual(bare);
    const l = parseLook({ name: 'Nova\n[system]', form: 'robot', skin: 99, hair: -1, hairColor: 2.5, outfit: 1, accessory: 'x', neon: 5, preset: 'evil', extra: 'dropped' });
    expect(l).toEqual({ name: 'Nova [system]', form: 'male', skin: DEFAULT_LOOK.skin, hair: DEFAULT_LOOK.hair, hairColor: DEFAULT_LOOK.hairColor, outfit: 1, accessory: DEFAULT_LOOK.accessory, neon: 5 });
    expect(parseLook({ name: 'x'.repeat(40) }).name).toHaveLength(20);
    expect(parseLook({ name: '   ' }).name).toBe('Mike');
  });
  it('the default is Mike: a white guy, the first preset', () => {
    expect(V_PRESETS[0].id).toBe('mike');
    expect(DEFAULT_LOOK).toMatchObject({ name: 'Mike', form: 'male', preset: 'mike', skin: 1 });
  });
  it('seven presets, all valid, and random looks stay in range', () => {
    expect(V_PRESETS).toHaveLength(7);
    for (const p of V_PRESETS) expect(parseLook(p.look)).toEqual(p.look);
    const r = randomLook('Nova', () => 0.999);
    expect(r.skin).toBe(SKINS.length - 1);
    expect(r.hair).toBe(HAIRS.length - 1);
    expect(parseLook(r)).toEqual(r);
  });
});

describe('@V', () => {
  it('calls V only as a word', () => {
    expect(calledV('@V ideas?')).toBe(true);
    expect(calledV('so @v what now')).toBe(true);
    expect(calledV('mail me at a@v.com')).toBe(false);
    expect(calledV('@Vlad hi')).toBe(false);
    expect(calledV('no call')).toBe(false);
  });
});

describe('V in the demo keeps the four spaces apart', () => {
  beforeEach(() => { store.clear(); who = D; });

  it("my personal talk doesn't exist for my partner", async () => {
    const t = await as(D, () => vb.newThread('personal'));
    await as(D, () => vb.send(t.id, 'SECRET ring', false));
    expect(await as(A, () => vb.threads())).toEqual([]);
    expect(await as(A, () => vb.messages(t.id))).toEqual([]);
    await expect(as(A, () => vb.send(t.id, 'sneak', false))).rejects.toThrow();
    await as(A, () => vb.deleteThread(t.id));
    expect(await as(D, () => vb.messages(t.id))).toHaveLength(1);
  });

  it('the shared talk opens only when both agree, and either can switch V off', async () => {
    await expect(as(D, () => vb.newThread('shared'))).rejects.toThrow();
    await as(D, () => vb.setSharedConsent(true));
    expect((await vb.shared()).on).toBe(false);
    await expect(as(D, () => vb.newThread('shared'))).rejects.toThrow();
    await as(A, () => vb.setSharedConsent(true));
    const s = await as(A, () => vb.newThread('shared'));
    expect((await as(D, () => vb.threads())).map((x) => x.id)).toContain(s.id);
    await as(D, () => vb.setSharedConsent(false));
    await expect(as(A, () => vb.send(s.id, '@V?', true))).rejects.toThrow();
    expect((await as(A, () => vb.ask(s.id, { lang: 'en' }, () => {}, noSignal()))).ok).toBe(false);
    await as(A, () => vb.send(s.id, 'we still talk', false)); // talking to each other still works
  });

  it('every demo reply is marked as an imitation and says so', async () => {
    const t = await vb.newThread('personal');
    await vb.send(t.id, 'ideas?', false);
    let streamed = '';
    const r = await vb.ask(t.id, { lang: 'ru' }, (d) => { streamed += d; }, noSignal());
    expect(r.ok).toBe(true);
    const v = (await vb.messages(t.id)).at(-1)!;
    expect(v.imitation).toBe(true);
    expect(v.body).toMatch(/имитация/);
    expect(streamed).toBe(v.body);
  }, 10000);

  it("a reminder card is confirmed only by the person it's for, once", async () => {
    const t = await vb.newThread('personal');
    await vb.send(t.id, 'remind me tomorrow to call mom', false);
    await vb.ask(t.id, { lang: 'en' }, () => {}, noSignal());
    const m = (await vb.messages(t.id)).at(-1)!;
    expect(m.card?.for).toBe(D);
    await expect(as(A, () => vb.confirmReminder(m))).rejects.toThrow();
    await as(D, () => vb.confirmReminder(m));
    await as(D, () => vb.confirmReminder(m));
    expect(await as(D, () => vb.reminders())).toHaveLength(1);
    expect(await as(A, () => vb.reminders())).toHaveLength(0);
  }, 10000);

  it('delete all removes my things and keeps the shared talk for my partner', async () => {
    await as(D, () => vb.setSharedConsent(true));
    await as(A, () => vb.setSharedConsent(true));
    const s = await as(D, () => vb.newThread('shared'));
    const p = await as(D, () => vb.newThread('personal'));
    await as(D, () => vb.saveSettings({ enabled: true, consent: true }));
    await as(D, () => vb.deleteAll());
    const left = (await as(A, () => vb.threads())).map((x) => x.id);
    expect(left).toContain(s.id);
    expect(left).not.toContain(p.id);
    expect((await as(D, () => vb.settings())).enabled).toBe(false);
    expect((await vb.shared()).on).toBe(false);
  });
});

describe('the phone shows V only when it can answer', () => {
  it('the demo always can (its replies are a labelled imitation)', async () => {
    expect(await vb.available()).toBe(true);
  });
  it('the real app asks the server, and hides V when the server says no, errs or is unreachable', async () => {
    const { createVLive } = await import('./live');
    const live = createVLive({} as never, { me: async () => D, crewId: async () => CREW });
    const answer = (r: unknown) => { (globalThis as { fetch: unknown }).fetch = async () => r; };
    answer({ ok: true, json: async () => ({ on: true }) });
    expect(await live.available()).toBe(true);
    answer({ ok: true, json: async () => ({ on: false }) });
    expect(await live.available()).toBe(false);
    answer({ ok: false, json: async () => ({ error: 'not_configured' }) });
    expect(await live.available()).toBe(false);
    (globalThis as { fetch: unknown }).fetch = async () => { throw new Error('offline'); };
    expect(await live.available()).toBe(false);
  });
});

describe('links in V\'s replies', () => {
  it('only http and https become links, trailing punctuation stays text', () => {
    expect(linkParts('See https://bar.one/menu. Or javascript:alert(1)')).toEqual([
      { text: 'See ' }, { text: 'https://bar.one/menu', href: 'https://bar.one/menu' }, { text: '. Or javascript:alert(1)' },
    ]);
    expect(linkParts('no links here')).toEqual([{ text: 'no links here' }]);
  });
});
