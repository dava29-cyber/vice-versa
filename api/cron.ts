// Scheduled by Vercel (see "crons" in vercel.json):
//   /api/cron?job=daily    every evening: reminds players who haven't logged today's money yet,
//                          and tells each couple what is on their calendar tomorrow
//   /api/cron?job=monthly  on the 1st: tells everyone their monthly recap is ready
import type { IncomingMessage, ServerResponse } from 'node:http';
import { adminClient, nyDay, nyLastMonthName, pushToUser, serverConfigError } from './_lib/push.js';
import { remindersFor, tomorrowOf, type PlanRow } from './_lib/calendar.js';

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
    // tomorrow on the calendar, one push per person (the calendar must never stop the money reminder)
    try {
      const tomorrow = tomorrowOf(today);
      const [{ data: crews }, { data: members }, { data: plans }] = await Promise.all([
        admin.from('crews').select('id, started_on'),
        admin.from('profiles').select('id, crew_id').not('crew_id', 'is', null),
        admin.from('events').select('crew_id, title, day, at_time, yearly').or(`day.eq.${tomorrow},yearly.is.true`),
      ]);
      const subscribed = new Set(players);
      for (const c of crews ?? []) {
        const lines = remindersFor(((plans ?? []) as (PlanRow & { crew_id: string })[]).filter((p) => p.crew_id === c.id), c.started_on as string | null, tomorrow);
        if (!lines.length) continue;
        for (const m of (members ?? []).filter((x) => x.crew_id === c.id && subscribed.has(x.id as string))) {
          sent += await pushToUser(admin, m.id as string, {
            title: 'Tomorrow 📅',
            body: lines.join('\n'),
            url: '/?calendar',
            tag: `calendar-${tomorrow}`,
          });
        }
      }
    } catch (e) {
      console.error('calendar reminders failed', e);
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
