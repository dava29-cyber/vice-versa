// V in demo mode: everything stays in this browser, and V's replies are an imitation written by the app,
// marked as such on every line. No AI is called and nothing is sent anywhere.
import type { AskResult, VBackend, VCrew, VMsg, VReminder, VSettings, VThread } from './types';

const KEY = 'vv-v-demo';

interface Db {
  settings: Record<string, VSettings>;
  crew: VCrew | null;
  agreed: string[];
  threads: VThread[];
  messages: VMsg[];
  reminders: (VReminder & { user_id: string })[];
}

const empty = (): Db => ({ settings: {}, crew: null, agreed: [], threads: [], messages: [], reminders: [] });

const IMITATION = {
  en: 'Demo — this is an imitation, not AI. In the real app V would answer here, using only this conversation. AI isn’t connected in this preview.',
  uk: 'Демо — це імітація, а не AI. У справжньому застосунку тут відповів би V, спираючись лише на цю розмову. У цьому прев’ю AI не підключено.',
  ru: 'Демо — это имитация, а не AI. В настоящем приложении здесь ответил бы V, опираясь только на этот разговор. В этом превью AI не подключён.',
} as const;
const CARD_NOTE = {
  en: 'Here is how a reminder looks: confirm it on the card.',
  uk: 'Ось як виглядає нагадування: підтвердь його на картці.',
  ru: 'Вот как выглядит напоминание: подтверди его на карточке.',
} as const;

const uuid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createVDemo(ctx: { me: () => string; crewId: () => string | null; members: () => string[] }): VBackend {
  const listeners = new Set<() => void>();
  const read = (): Db => {
    try { return { ...empty(), ...JSON.parse(localStorage.getItem(KEY) ?? '{}') }; } catch { return empty(); }
  };
  const write = (db: Db) => { localStorage.setItem(KEY, JSON.stringify(db)); listeners.forEach((l) => l()); };
  const visible = (t: VThread) => (t.kind === 'personal' ? t.owner === ctx.me() : t.crew_id === ctx.crewId());
  const sharedOn = (db: Db) => ctx.members().length === 2 && ctx.members().every((m) => db.agreed.includes(m));
  const defaults: VSettings = { enabled: false, consent_at: null, history_days: 30, look: null };
  window.addEventListener('storage', (e) => { if (e.key === KEY) listeners.forEach((l) => l()); });

  const api: VBackend = {
    demo: true,
    async available() { return true; }, // the demo always has its labelled imitation
    async settings() { return read().settings[ctx.me()] ?? { ...defaults }; },
    async saveSettings(patch) {
      const db = read();
      const cur = db.settings[ctx.me()] ?? { ...defaults };
      const { consent, ...rest } = patch;
      db.settings[ctx.me()] = { ...cur, ...rest, ...(consent ? { consent_at: new Date().toISOString() } : {}) };
      write(db);
    },
    async crew() { return ctx.crewId() ? read().crew : null; },
    async saveCrew(patch) {
      const db = read();
      db.crew = { look: null, history_days: 30, ...(db.crew ?? {}), ...patch, updated_by: ctx.me() };
      write(db);
    },
    async shared() { const db = read(); return { agreed: db.agreed.filter((a) => ctx.members().includes(a)), on: sharedOn(db) }; },
    async setSharedConsent(on) {
      const db = read();
      db.agreed = db.agreed.filter((a) => a !== ctx.me());
      if (on) db.agreed.push(ctx.me());
      write(db);
    },
    async threads() {
      return read().threads.filter(visible).sort((a, b) => b.last_at.localeCompare(a.last_at));
    },
    async newThread(kind) {
      const db = read();
      if (kind === 'shared') {
        if (!sharedOn(db)) throw new Error('both partners must agree first');
        const existing = db.threads.find((t) => t.kind === 'shared' && t.crew_id === ctx.crewId());
        if (existing) return existing;
      }
      const now = new Date().toISOString();
      const t: VThread = { id: uuid(), kind, owner: kind === 'personal' ? ctx.me() : null, crew_id: kind === 'shared' ? ctx.crewId() : null, title: '', created_at: now, last_at: now };
      db.threads.push(t);
      write(db);
      return t;
    },
    async deleteThread(id) {
      const db = read();
      const t = db.threads.find((x) => x.id === id);
      if (!t || !visible(t)) return;
      db.threads = db.threads.filter((x) => x.id !== id);
      db.messages = db.messages.filter((m) => m.thread_id !== id);
      write(db);
    },
    async messages(threadId) {
      const db = read();
      const t = db.threads.find((x) => x.id === threadId);
      if (!t || !visible(t)) return [];
      return db.messages.filter((m) => m.thread_id === threadId);
    },
    async send(threadId, body, toV) {
      const db = read();
      const t = db.threads.find((x) => x.id === threadId);
      if (!t || !visible(t)) throw new Error('not found');
      if (toV && t.kind === 'shared' && !sharedOn(db)) throw new Error('V is off in this conversation');
      const m: VMsg = { id: uuid(), thread_id: threadId, role: 'user', author: ctx.me(), body: body.trim().slice(0, 2000), to_v: toV, card: null, status: 'done', created_at: new Date().toISOString() };
      db.messages.push(m);
      t.last_at = m.created_at;
      write(db);
      return m;
    },
    async ask(threadId, o, onDelta, signal): Promise<AskResult> {
      const db = read();
      const t = db.threads.find((x) => x.id === threadId);
      if (!t || !visible(t)) return { ok: false, code: 'not_found' };
      if (t.kind === 'shared' && !sharedOn(db)) return { ok: false, code: 'shared_off' };
      if (o.regenerate) {
        const last = db.messages.filter((m) => m.thread_id === threadId).at(-1);
        if (last?.role === 'v') { db.messages = db.messages.filter((m) => m.id !== last.id); write(db); }
      }
      const asked = read().messages.filter((m) => m.thread_id === threadId && m.role === 'user').at(-1);
      const lang = (o.lang === 'ru' || o.lang === 'uk' ? o.lang : 'en') as keyof typeof IMITATION;
      const wantsReminder = !!asked && /remind|напомни|нагадай/i.test(asked.body);
      const text = wantsReminder ? `${IMITATION[lang]} ${CARD_NOTE[lang]}` : IMITATION[lang];
      let out = '';
      await sleep(500);
      for (const w of text.split(' ')) {
        if (signal.aborted) break;
        out += (out ? ' ' : '') + w;
        onDelta((out === w ? '' : ' ') + w);
        await sleep(35);
      }
      let card: VMsg['card'] = null;
      if (wantsReminder && !signal.aborted && asked) {
        const due = new Date();
        due.setDate(due.getDate() + 1);
        due.setHours(9, 0, 0, 0);
        const local = `${due.getFullYear()}-${String(due.getMonth() + 1).padStart(2, '0')}-${String(due.getDate()).padStart(2, '0')} 09:00`;
        card = { type: 'reminder', for: ctx.me(), text: asked.body.replace(/^@v\s*/i, '').slice(0, 120), due_at: due.toISOString(), local };
      }
      const status = signal.aborted ? 'stopped' : 'done';
      if (!out) return { ok: true, id: null, status, card: null, nearCap: false };
      const db2 = read();
      const m: VMsg = { id: uuid(), thread_id: threadId, role: 'v', author: null, body: out, to_v: false, card, status, created_at: new Date().toISOString(), imitation: true };
      db2.messages.push(m);
      const tt = db2.threads.find((x) => x.id === threadId);
      if (tt) tt.last_at = m.created_at;
      write(db2);
      return { ok: true, id: m.id, status, card, nearCap: false };
    },
    async reminders() { return read().reminders.filter((r) => r.user_id === ctx.me()); },
    async confirmReminder(m) {
      if (!m.card || m.card.for !== ctx.me()) throw new Error('not yours');
      const db = read();
      if (db.reminders.some((r) => r.message_id === m.id)) return;
      db.reminders.push({ id: uuid(), user_id: ctx.me(), message_id: m.id, text: m.card.text, due_at: m.card.due_at, sent_at: null, cancelled_at: null });
      write(db);
    },
    async cancelReminder(id) {
      const db = read();
      const r = db.reminders.find((x) => x.id === id && x.user_id === ctx.me());
      if (r) { r.cancelled_at = new Date().toISOString(); write(db); }
    },
    subscribe(on) { listeners.add(on); return () => { listeners.delete(on); }; },
    async deleteAll() {
      const db = read();
      const mine = new Set(db.threads.filter((t) => t.kind === 'personal' && t.owner === ctx.me()).map((t) => t.id));
      db.threads = db.threads.filter((t) => !mine.has(t.id));
      db.messages = db.messages.filter((m) => !mine.has(m.thread_id));
      db.reminders = db.reminders.filter((r) => r.user_id !== ctx.me());
      db.agreed = db.agreed.filter((a) => a !== ctx.me());
      delete db.settings[ctx.me()];
      write(db);
    },
  };
  return api;
}
