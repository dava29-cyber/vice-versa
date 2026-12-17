// Vercel serverless function: POST /api/v  { thread_id, regenerate?, lang? }   Authorization: Bearer <user JWT>
// GET /api/v → {on}: whether V can answer here (the phone hides V otherwise).
// V answers the latest message in one of the caller's own V conversations. Reads go through the caller's own
// session, so the database decides what they can see; the admin key only writes V's line, the lock and the
// spend counters. Streams NDJSON: {"t":"delta","text"} … then {"t":"done",…} or {"t":"error","code"}.
// Off (503 not_configured) until the owner sets V_PROVIDER and a key; see docs/companion/providers.md.
import type { IncomingMessage, ServerResponse } from 'node:http';
import { createClient } from '@supabase/supabase-js';
import { adminClient } from './_lib/push.js';
import { limitsFrom } from './_lib/v/budget.js';
import { getProvider, vStatus } from './_lib/v/provider.js';
import { runTurn, type Reserve, type TurnEvent } from './_lib/v/turn.js';
import type { VMessage, VThread } from './_lib/v/types.js';

type Req = IncomingMessage & { body?: unknown };
const env = process.env;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function send(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.setHeader('Cache-Control', 'no-store');
  res.end(JSON.stringify(data));
}

async function readBody(req: Req): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') return req.body as Record<string, unknown>;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const c of req) { size += (c as Buffer).length; if (size > 4096) throw new Error('too big'); chunks.push(c as Buffer); }
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

export default async function handler(req: Req, res: ServerResponse) {
  if (req.method === 'GET') return send(res, 200, vStatus(env)); // the phone asks whether to show V at all
  if (req.method !== 'POST') return send(res, 405, { error: 'post_or_get' });
  if (!vStatus(env).on) return send(res, 503, { error: 'not_configured' });
  const provider = getProvider(env)!;
  const url = (env.SUPABASE_URL ?? env.VITE_SUPABASE_URL)!;
  const anon = (env.SUPABASE_ANON_KEY ?? env.VITE_SUPABASE_ANON_KEY)!;

  const auth = String(req.headers.authorization ?? '');
  const jwt = auth.startsWith('Bearer ') ? auth.slice(7) : '';
  if (!jwt) return send(res, 401, { error: 'signed_out' });
  let body: Record<string, unknown>;
  try { body = await readBody(req); } catch { return send(res, 400, { error: 'bad_json' }); }
  const threadId = String(body.thread_id ?? '');
  if (!UUID.test(threadId)) return send(res, 400, { error: 'bad_thread' });

  const as = createClient(url, anon, { auth: { persistSession: false }, global: { headers: { Authorization: `Bearer ${jwt}` } } });
  const { data: who } = await as.auth.getUser(jwt);
  const uid = who.user?.id;
  if (!uid) return send(res, 401, { error: 'signed_out' });
  const admin = adminClient();
  const log = (code: string) => console.error('v', code); // codes only: never message text

  const ac = new AbortController();
  res.on('close', () => { if (!res.writableEnded) ac.abort(); });

  let started = false;
  const emit = (e: TurnEvent) => {
    if (!started) {
      started = true;
      res.writeHead(200, { 'Content-Type': 'application/x-ndjson; charset=utf-8', 'Cache-Control': 'no-store', 'X-Accel-Buffering': 'no' });
    }
    if (!res.writableEnded) res.write(`${JSON.stringify(e)}\n`);
  };

  const result = await runTurn({
    uid,
    provider,
    limits: limitsFrom(env),
    now: () => new Date(),
    thread: async (id) => (await as.from('v_threads').select('id, kind, owner, crew_id, closed_at').eq('id', id).maybeSingle()).data as VThread | null,
    messages: async (id, limit) => {
      const { data } = await as.from('v_messages').select('id, thread_id, role, author, body, to_v, status, card, created_at')
        .eq('thread_id', id).order('created_at', { ascending: false }).limit(limit);
      return ((data ?? []) as VMessage[]).reverse();
    },
    settings: async () => (await as.from('v_settings').select('enabled, look').eq('user_id', uid).maybeSingle()).data,
    me: async () => (await as.from('profiles').select('crew_id, time_zone, locale').eq('id', uid).maybeSingle()).data
      ?? { crew_id: null, time_zone: null, locale: null },
    sharedOn: async (crew) => (await as.rpc('v_shared_on', { c: crew })).data === true,
    crewLook: async (crew) => (await as.from('v_crew').select('look').eq('crew_id', crew).maybeSingle()).data?.look ?? null,
    speakers: async (crew) => {
      const { data } = await as.from('profiles').select('id, name').eq('crew_id', crew);
      return Object.fromEntries((data ?? []).map((p) => [p.id as string, String(p.name ?? '')]));
    },
    lock: async (id) => {
      const now = new Date();
      const { data } = await admin.from('v_threads').update({ busy_until: new Date(now.getTime() + 90_000).toISOString() })
        .eq('id', id).or(`busy_until.is.null,busy_until.lt.${now.toISOString()}`).select('id');
      return (data ?? []).length === 1;
    },
    unlock: async (id) => { await admin.from('v_threads').update({ busy_until: null }).eq('id', id); },
    reserve: async (key, micro) => {
      const l = limitsFrom(env);
      const { data, error } = await admin.rpc('v_reserve', { k: key, uid, micro, cap_micro: l.capMicro, per_day: l.perDay, per_minute: l.perMinute });
      if (error) { log('reserve'); return 'budget'; } // if the counter can't be read, don't spend
      return data as Reserve;
    },
    settle: async (key, held, spent) => {
      await admin.rpc('v_settle', { k: key, held, spent });
      const month = new Date().toISOString().slice(0, 7) + '-01';
      const { data } = await admin.from('v_usage').select('spent_micro').eq('crew_key', key).eq('month', month).maybeSingle();
      return Number(data?.spent_micro ?? 0);
    },
    removeMessage: async (id) => { await admin.from('v_messages').delete().eq('id', id).eq('role', 'v'); },
    saveV: async (threadId, text, card, status) => {
      const { data, error } = await admin.from('v_messages').insert({ thread_id: threadId, role: 'v', author: null, body: text, card, status }).select('id').single();
      if (error || !data) throw new Error('save');
      return data.id as string;
    },
    log,
  }, { thread_id: threadId, regenerate: body.regenerate === true, lang: typeof body.lang === 'string' ? body.lang : undefined }, emit, ac.signal);

  if (!started) return send(res, result.status, { error: result.code });
  res.end();
}
