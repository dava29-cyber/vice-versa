// Vercel serverless function: POST /api/notify
// Sends a Web Push notification to the other player in your crew.
// Body: { to: string, title: string, body: string, url?: string }
// Header: Authorization: Bearer <the sender's Supabase access token>
import webpush from 'web-push';
import { createClient } from '@supabase/supabase-js';
import type { IncomingMessage, ServerResponse } from 'node:http';

type Req = IncomingMessage & { body?: unknown };

const {
  VITE_SUPABASE_URL, SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY,
  VITE_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT,
} = process.env;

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
  const url = SUPABASE_URL ?? VITE_SUPABASE_URL;
  if (!url || !SUPABASE_SERVICE_ROLE_KEY || !VITE_VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY) {
    return send(res, 500, { error: 'Server is missing environment variables (see README)' });
  }

  const token = (req.headers.authorization ?? '').replace(/^Bearer\s+/i, '');
  if (!token) return send(res, 401, { error: 'Missing token' });

  let body: Record<string, unknown>;
  try { body = await readBody(req); } catch { return send(res, 400, { error: 'Bad JSON' }); }
  const to = String(body.to ?? '');
  const title = String(body.title ?? 'VICE VERSA').slice(0, 80);
  const text = String(body.body ?? '').slice(0, 240);
  const link = typeof body.url === 'string' && body.url.startsWith('/') ? body.url : '/';
  if (!to) return send(res, 400, { error: 'Missing recipient' });

  const admin = createClient(url, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });

  // Who is sending? Verify the token with Supabase.
  const { data: auth, error: authErr } = await admin.auth.getUser(token);
  if (authErr || !auth.user) return send(res, 401, { error: 'Invalid token' });

  // Sender and recipient must be in the same crew.
  const { data: people } = await admin.from('profiles').select('id, crew_id').in('id', [auth.user.id, to]);
  const sender = people?.find((p) => p.id === auth.user.id);
  const recipient = people?.find((p) => p.id === to);
  if (!sender?.crew_id || sender.crew_id !== recipient?.crew_id) return send(res, 403, { error: 'Not your crew' });

  const { data: subs } = await admin.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', to);
  webpush.setVapidDetails(VAPID_SUBJECT || 'mailto:admin@example.com', VITE_VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);

  const payload = JSON.stringify({ title, body: text, url: link, tag: link });
  let sent = 0;
  await Promise.all(
    (subs ?? []).map(async (s) => {
      try {
        await webpush.sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24, urgency: 'high' });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        // Phone unsubscribed or reinstalled the app: forget that subscription.
        if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('id', s.id);
      }
    }),
  );
  return send(res, 200, { sent });
}
