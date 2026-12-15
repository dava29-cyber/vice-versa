// Scheduled by Vercel (see "crons" in vercel.json):
//   /api/cron?job=daily    every evening: reminds players who haven't logged today's money yet
//   /api/cron?job=monthly  on the 1st: tells everyone their monthly recap is ready
import type { IncomingMessage, ServerResponse } from 'node:http';
import { adminClient, nyDay, nyLastMonthName, pushToUser, serverConfigError } from './_lib/push.js';

function send(res: ServerResponse, status: number, data: unknown) {
  res.statusCode = status;
  res.setHeader('Content-Type', 'application/json');
  res.end(JSON.stringify(data));
}

export default async function handler(req: IncomingMessage, res: ServerResponse) {
  const secret = process.env.CRON_SECRET;
  if (!secret || req.headers.authorization !== `Bearer ${secret}`) return send(res, 401, { error: 'Unauthorized' });
  const cfg = serverConfigError();
  if (cfg) return send(res, 500, { error: cfg });

  const job = new URL(req.url ?? '/', 'http://x').searchParams.get('job');
  const admin = adminClient();
  const { data: subs } = await admin.from('push_subscriptions').select('user_id');
  const players = [...new Set((subs ?? []).map((s) => s.user_id as string))];
  let sent = 0;

  if (job === 'daily') {
    const today = nyDay();
    const { data: logged } = await admin.from('money_entries').select('user_id').eq('day', today);
    const done = new Set((logged ?? []).map((e) => e.user_id as string));
    for (const uid of players) {
      if (done.has(uid)) continue;
      sent += await pushToUser(admin, uid, {
        title: 'End of the day 💸',
        body: 'How much did you make and spend today? Log it in the Bank.',
        url: '/?tab=bank',
        tag: 'daily-money',
      });
    }
  } else if (job === 'monthly') {
    const month = nyLastMonthName();
    for (const uid of players) {
      sent += await pushToUser(admin, uid, {
        title: `${month} complete`,
        body: `See how much you two saved in ${month}. Your monthly recap is ready.`,
        url: '/?tab=bank',
        tag: 'monthly-recap',
      });
    }
  } else {
    return send(res, 400, { error: 'Unknown job' });
  }
  return send(res, 200, { job, sent });
}
