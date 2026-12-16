// Vercel serverless function: POST /api/activity  { id }
// Called by the database (pg_net, see supabase/migrations/2026-12-18-activity.sql) when a line of someone's
// activity feed is new or has grown. Reads the line itself, so nothing in the request can change what is sent.
// Header: x-vv-secret: <CRON_SECRET>
import type { IncomingMessage, ServerResponse } from 'node:http';
import { timingSafeEqual } from 'node:crypto';
import { adminClient, pushToUser, serverConfigError, safeTag } from './_lib/push.js';
import { activityPushText, activityUrl, chatMuted, DEFAULT_PREFS, langOf, shouldPush, type Level, type Prefs } from './_lib/activityPush.js';

type Req = IncomingMessage & { body?: unknown };

function send(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

async function readBody(req: Req): Promise<Record<string, unknown>> {
  if (req.body && typeof req.body === 'object') return req.body as Record<string, unknown>;
  if (typeof req.body === 'string') return JSON.parse(req.body);
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export default async function handler(req: Req, res: ServerResponse) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const cfg = serverConfigError();
  if (cfg) return send(res, 500, { error: cfg });
  const secret = process.env.CRON_SECRET ?? '';
  const given = String(req.headers['x-vv-secret'] ?? '');
  if (!secret || !same(given, secret)) return send(res, 401, { error: 'Not the database' });

  let body: Record<string, unknown>;
  try { body = await readBody(req); } catch { return send(res, 400, { error: 'Bad JSON' }); }
  const id = String(body.id ?? '');
  if (!/^[0-9a-f-]{36}$/i.test(id)) return send(res, 400, { error: 'Bad id' });

  const admin = adminClient();
  const { data: line } = await admin.from('activity').select('*').eq('id', id).maybeSingle();
  if (!line || line.read_at) return send(res, 200, { sent: 0, why: 'gone or read' });
  const [{ data: people }, { data: prefRow }] = await Promise.all([
    admin.from('profiles').select('id, name, locale, time_zone').in('id', [line.recipient, line.actor]),
    admin.from('notification_prefs').select('*').eq('user_id', line.recipient).maybeSingle(),
  ]);
  const to = people?.find((p) => p.id === line.recipient);
  const actor = people?.find((p) => p.id === line.actor);
  if (!to) return send(res, 200, { sent: 0, why: 'no recipient' });
  const prefs: Prefs = { ...DEFAULT_PREFS, ...(prefRow ?? {}) };
  if (!shouldPush(prefs, line.level as Level, line.category, new Date(), to.time_zone)) return send(res, 200, { sent: 0, why: 'settings' });

  // the chat is open on their phone: they are reading it already
  if (String(line.kind).startsWith('chat.')) {
    const { data: reads } = await admin.from('chat_reads').select('active_until').eq('user_id', line.recipient).maybeSingle();
    if (chatMuted(reads?.active_until ?? null, new Date())) return send(res, 200, { sent: 0, why: 'in chat' });
  }

  const text = activityPushText(langOf(to.locale), prefs.preview, { kind: line.kind, data: line.data ?? {}, actorName: actor?.name ?? '', count: line.count });
  const sent = await pushToUser(admin, line.recipient, {
    title: text.title, body: text.body, url: activityUrl(line.ref_table, line.ref_id), tag: safeTag(line.group_key ?? line.id),
  });
  return send(res, 200, { sent });
}
