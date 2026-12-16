import { sendNotification, setVapidDetails } from 'web-push';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

const env = process.env;

export function serverConfigError(): string | null {
  const url = env.SUPABASE_URL ?? env.VITE_SUPABASE_URL;
  if (!url || !env.SUPABASE_SERVICE_ROLE_KEY || !env.VITE_VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY) {
    return 'Server is missing environment variables (see README)';
  }
  return null;
}

export function adminClient(): SupabaseClient {
  return createClient((env.SUPABASE_URL ?? env.VITE_SUPABASE_URL)!, env.SUPABASE_SERVICE_ROLE_KEY!, {
    auth: { persistSession: false },
  });
}

/** Real browser push services only: the server never posts to an address a player made up. */
export function isPushService(endpoint: string): boolean {
  try {
    const u = new URL(endpoint);
    return u.protocol === 'https:' && /(^|\.)(push\.apple\.com|fcm\.googleapis\.com|push\.services\.mozilla\.com|notify\.windows\.com)$/.test(u.hostname);
  } catch {
    return false;
  }
}

export interface PushMessage { title: string; body: string; url?: string; tag?: string }

/** Send to every phone a player has enabled. Forgets phones that unsubscribed. Returns how many got it. */
export async function pushToUser(admin: SupabaseClient, userId: string, msg: PushMessage): Promise<number> {
  setVapidDetails(env.VAPID_SUBJECT || 'mailto:admin@example.com', env.VITE_VAPID_PUBLIC_KEY!, env.VAPID_PRIVATE_KEY!);
  const { data: subs } = await admin.from('push_subscriptions').select('id, endpoint, p256dh, auth').eq('user_id', userId);
  const payload = JSON.stringify({ title: msg.title, body: msg.body, url: msg.url ?? '/', tag: msg.tag ?? msg.url ?? '/' });
  let sent = 0;
  await Promise.all(
    (subs ?? []).filter((s) => isPushService(s.endpoint)).map(async (s) => {
      try {
        await sendNotification({ endpoint: s.endpoint, keys: { p256dh: s.p256dh, auth: s.auth } }, payload, { TTL: 60 * 60 * 24, urgency: 'high' });
        sent++;
      } catch (e) {
        const code = (e as { statusCode?: number }).statusCode;
        if (code === 404 || code === 410) await admin.from('push_subscriptions').delete().eq('id', s.id);
      }
    }),
  );
  return sent;
}

/** Today's date in New York, YYYY-MM-DD. */
/** A notification tag from a client: short letters, digits and - _ : . only, otherwise none. */
export function safeTag(t: unknown): string | undefined {
  return typeof t === 'string' && /^[\w:.-]{1,64}$/.test(t) ? t : undefined;
}

export function nyDay(d = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York', year: 'numeric', month: '2-digit', day: '2-digit' }).format(d);
}

/** Last month's name in New York, e.g. "November". */
export function nyLastMonthName(d = new Date()): string {
  const [y, m] = nyDay(d).split('-').map(Number);
  return new Date(Date.UTC(y, m - 2, 15)).toLocaleDateString('en-US', { month: 'long', timeZone: 'UTC' });
}
