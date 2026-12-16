// Vercel serverless function: POST /api/notify
// Sends a Web Push notification to the other player in your crew.
// Body: { to: string, title: string, body: string, url?: string, tag?: string, category?: string }
// The recipient's settings apply: a category switched off, quiet hours, a hidden lock screen.
// A tag makes the phone replace an earlier notification with the same tag instead of stacking a copy.
// Header: Authorization: Bearer <the sender's Supabase access token>
import type { IncomingMessage, ServerResponse } from 'node:http';
import { adminClient, pushToUser, serverConfigError, safeTag } from './_lib/push.js';
import { activityPushText, DEFAULT_PREFS, langOf, shouldPush, type Prefs } from './_lib/activityPush.js';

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

export default async function handler(req: Req, res: ServerResponse) {
  if (req.method !== 'POST') return send(res, 405, { error: 'POST only' });
  const cfg = serverConfigError();
  if (cfg) return send(res, 500, { error: cfg });

  const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return send(res, 401, { error: 'Missing token' });

  let body: Record<string, unknown>;
  try { body = await readBody(req); } catch { return send(res, 400, { error: 'Bad JSON' }); }
  const to = String(body.to ?? '');
  const title = String(body.title ?? 'VICE VERSA').slice(0, 80);
  const text = String(body.body ?? '').slice(0, 240);
  const link = typeof body.url === 'string' && body.url.startsWith('/') ? body.url : '/';
  if (!to) return send(res, 400, { error: 'Missing recipient' });

  const admin = adminClient();

  // Who is sending? Verify the token with Supabase.
  const { data: auth, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !auth.user) return send(res, 401, { error: 'Invalid token' });

  // Sender and recipient must be in the same crew.
  const { data: people } = await admin.from('profiles').select('id, crew_id, locale, time_zone').in('id', [auth.user.id, to]);
  const sender = people?.find((p) => p.id === auth.user.id);
  const recipient = people?.find((p) => p.id === to);
  if (!sender?.crew_id || sender.crew_id !== recipient?.crew_id) return send(res, 403, { error: 'Not your crew' });

  const { data: prefRow } = await admin.from('notification_prefs').select('*').eq('user_id', to).maybeSingle();
  const prefs: Prefs = { ...DEFAULT_PREFS, ...(prefRow ?? {}) };
  const category = typeof body.category === 'string' ? body.category : 'play';
  if (!shouldPush(prefs, 'regular', category, new Date(), recipient?.time_zone)) return send(res, 200, { sent: 0, why: 'settings' });
  const shown = prefs.preview === 'hidden'
    ? activityPushText(langOf(recipient?.locale), 'hidden', { kind: '', data: {}, actorName: '', count: 1 })
    : { title, body: text };
  const sent = await pushToUser(admin, to, { title: shown.title, body: shown.body, url: link, tag: safeTag(body.tag) });
  return send(res, 200, { sent });
}
