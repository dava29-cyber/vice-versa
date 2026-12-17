// One answer from V, from the checks to the saved line. Everything outside (database, model, clock) comes in
// through TurnDeps, so tests run the real flow against in-memory fakes. Logs carry codes only, never text.
import { costMicro, nearCap, SEARCHES_PER_ANSWER, worstCaseMicro, type Limits } from './budget.js';
import { buildRequest, IsolationError } from './prompt.js';
import { reminderCard, REMINDER_TOOL, type ReminderCard } from './reminders.js';
import type { Form, Lang, Persona, Provider, Source, Usage, VMessage, VThread } from './types.js';

export type Reserve = 'ok' | 'budget' | 'day' | 'minute';

export interface TurnDeps {
  uid: string;
  provider: Provider;
  limits: Limits;
  now: () => Date;
  // read as the person, so the database's own rules decide what they can see
  thread(id: string): Promise<VThread | null>;
  messages(threadId: string, limit: number): Promise<VMessage[]>; // oldest first
  settings(): Promise<{ enabled: boolean; look: unknown } | null>;
  me(): Promise<{ crew_id: string | null; time_zone: string | null; locale: string | null }>;
  sharedOn(crewId: string): Promise<boolean>;
  crewLook(crewId: string): Promise<unknown>;
  speakers(crewId: string): Promise<Record<string, string>>;
  // written by the server
  lock(threadId: string): Promise<boolean>;
  unlock(threadId: string): Promise<void>;
  reserve(key: string, micro: number): Promise<Reserve>;
  /** returns what the month has cost so far */
  settle(key: string, held: number, spent: number): Promise<number>;
  removeMessage(id: string): Promise<void>;
  saveV(threadId: string, body: string, card: ReminderCard | null, status: 'done' | 'stopped'): Promise<string>;
  log(code: string): void;
}

export type TurnEvent =
  | { t: 'delta'; text: string }
  | { t: 'done'; id: string | null; status: 'done' | 'stopped'; card: ReminderCard | null; near_cap: boolean }
  | { t: 'error'; code: string };

export interface TurnInput { thread_id: string; regenerate?: boolean; lang?: string }

const LANGS = ['en', 'uk', 'ru'] as const;
const SOURCES: Record<Lang, string> = { en: 'Sources:', uk: 'Джерела:', ru: 'Источники:' };

/** The search sources under an answer: http(s) only, one line each, no repeats, at most five. */
export function sourcesText(items: Source[], lang: Lang): string {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const s of items) {
    let url: URL;
    try { url = new URL(s.url); } catch { continue; }
    if (!/^https?:$/.test(url.protocol) || seen.has(url.href)) continue;
    seen.add(url.href);
    const title = (s.title ?? '').replace(/[\r\n]+/g, ' ').trim().slice(0, 80) || url.hostname;
    lines.push(`${title}: ${url.href}`);
    if (lines.length === 5) break;
  }
  return lines.length ? `${SOURCES[lang]}\n${lines.join('\n')}` : '';
}

const CARD_LINE: Record<Lang, string> = {
  en: 'Here is a reminder: confirm it on the card.',
  uk: 'Пропоную нагадування: підтвердьте його на картці.',
  ru: 'Предлагаю напоминание: подтвердите его на карточке.',
};
const langOf = (s: unknown): Lang | null => (LANGS as readonly string[]).includes(String(s).slice(0, 2)) ? String(s).slice(0, 2) as Lang : null;

/** The name and grammatical form from a saved look; anything else in the look stays out of the model. */
export function personaOf(look: unknown): Persona {
  const l = (look && typeof look === 'object' ? look : {}) as { name?: unknown; form?: unknown };
  const name = typeof l.name === 'string' && l.name.trim() ? l.name.trim().slice(0, 20) : 'Mike';
  const form: Form = l.form === 'female' || l.form === 'male' || l.form === 'neutral' ? l.form : 'male'; // the default look is Mike
  return { name, form };
}

/**
 * Runs one turn. Returns an HTTP status and code when it stops before answering (nothing emitted then);
 * once it emits, the answer is streaming and ends with a `done` or `error` event.
 */
export async function runTurn(d: TurnDeps, input: TurnInput, emit: (e: TurnEvent) => void, signal: AbortSignal): Promise<{ status: number; code?: string }> {
  const thread = await d.thread(input.thread_id);
  if (!thread) return { status: 404, code: 'not_found' };
  if (thread.closed_at) return { status: 409, code: 'closed' };
  const settings = await d.settings();
  if (!settings?.enabled) return { status: 403, code: 'not_enabled' };
  if (thread.kind === 'shared' && !(thread.crew_id && await d.sharedOn(thread.crew_id))) return { status: 403, code: 'shared_off' };

  let msgs = await d.messages(thread.id, 40);
  let replace: VMessage | null = null;
  const last = msgs[msgs.length - 1];
  if (input.regenerate) {
    if (!last || last.role !== 'v') return { status: 409, code: 'nothing_to_answer' };
    replace = last;
    msgs = msgs.slice(0, -1);
    const asked = msgs[msgs.length - 1];
    if (!asked || asked.role !== 'user' || (thread.kind === 'shared' && !asked.to_v)) return { status: 409, code: 'nothing_to_answer' };
  } else if (!last || last.role !== 'user' || last.author !== d.uid || (thread.kind === 'shared' && !last.to_v)) {
    return { status: 409, code: 'nothing_to_answer' };
  }

  const me = await d.me();
  const lang = langOf(input.lang) ?? langOf(me.locale) ?? 'en';
  const timeZone = me.time_zone || 'America/New_York';
  const persona = personaOf(thread.kind === 'shared' ? await d.crewLook(thread.crew_id!) : settings.look);
  const speakers = thread.kind === 'shared' ? await d.speakers(thread.crew_id!) : undefined;
  const now = d.now();

  let req;
  try {
    req = buildRequest(thread, msgs, { persona, lang, now, timeZone, speakers, tools: [REMINDER_TOOL], maxTokens: d.limits.maxTokens, webSearch: d.limits.webSearch });
    if (d.limits.webSearch) req = { ...req, webSearch: { maxUses: SEARCHES_PER_ANSWER, timeZone } };
  } catch (e) {
    d.log(e instanceof IsolationError ? 'isolation' : 'build');
    return { status: e instanceof IsolationError ? 409 : 500, code: e instanceof IsolationError ? 'nothing_to_answer' : 'build' };
  }

  if (!(await d.lock(thread.id))) return { status: 409, code: 'busy' };
  const key = thread.crew_id ?? me.crew_id ?? d.uid;
  let held = 0;
  try {
    held = worstCaseMicro(d.provider.model, req);
    const r = await d.reserve(key, held);
    if (r !== 'ok') { held = 0; return { status: 429, code: r }; }
    if (replace) await d.removeMessage(replace.id);

    let text = '';
    let card: ReminderCard | null = null;
    const sources: Source[] = [];
    let usage: Usage | null = null;
    let stop = 'end_turn';
    let failed: string | null = null;
    try {
      for await (const ev of d.provider.stream(req, signal)) {
        if (ev.t === 'text') { text += ev.text; emit({ t: 'delta', text: ev.text }); }
        else if (ev.t === 'tool' && ev.name === REMINDER_TOOL.name && !card) card = reminderCard(ev.input, d.uid, now, timeZone);
        else if (ev.t === 'sources') sources.push(...ev.items);
        else if (ev.t === 'done') { usage = ev.usage; stop = ev.stop; }
      }
    } catch {
      if (!signal.aborted) failed = 'provider';
    }
    if (stop === 'refusal') failed = 'refusal';

    const status: 'done' | 'stopped' = signal.aborted || failed ? 'stopped' : 'done';
    const links = !failed && !signal.aborted && text.trim() ? sourcesText(sources, lang) : '';
    if (links) { const add = `\n\n${links}`; text = text.trimEnd() + add; emit({ t: 'delta', text: add }); }
    // The model sometimes proposes a card without a word; the conversation still gets a line.
    if (!text.trim() && card && !failed && !signal.aborted) { text = CARD_LINE[lang]; emit({ t: 'delta', text }); }
    const body = text.trim().slice(0, 8000);
    let id: string | null = null;
    if (body || card) id = await d.saveV(thread.id, body, failed ? null : card, status);

    const spent = usage ? costMicro(d.provider.model, usage) : held; // without a usage report, count the worst case
    const month = await d.settle(key, held, spent);
    held = 0;
    if (failed) { d.log(failed); emit({ t: 'error', code: failed }); }
    else emit({ t: 'done', id, status, card: id ? card : null, near_cap: nearCap(month, d.limits.capMicro) });
    return { status: 200 };
  } catch {
    d.log('turn');
    emit({ t: 'error', code: 'server' });
    return { status: 500, code: 'server' };
  } finally {
    if (held) await d.settle(key, held, held).catch(() => d.log('settle'));
    await d.unlock(thread.id).catch(() => d.log('unlock'));
  }
}
