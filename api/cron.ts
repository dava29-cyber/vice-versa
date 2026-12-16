// Scheduled by Vercel (see "crons" in vercel.json):
//   /api/cron?job=daily    every evening: reminds players who haven't logged today's money yet,
//                          and tells each couple what is on their calendar tomorrow
//   /api/cron?job=monthly  on the 1st: tells everyone their monthly recap is ready
import type { IncomingMessage, ServerResponse } from 'node:http';
import { adminClient, nyDay, pushToUser, serverConfigError } from './_lib/push.js';
import { cronText, langOf, type Lang } from './_lib/pushText.js';
import { remindersFor, tomorrowOf, type PlanRow } from './_lib/calendar.js';

type Admin = ReturnType<typeof adminClient>;
type Member = { id: string; crew_id: string | null; locale?: string | null };

/** Every player with a crew, and the language each one reads. Before the locale column exists, everyone reads English. */
async function members(admin: Admin): Promise<Member[]> {
  const withLocale = await admin.from('profiles').select('id, crew_id, locale');
  if (!withLocale.error) return (withLocale.data ?? []) as Member[];
  const plain = await admin.from('profiles').select('id, crew_id');
  return (plain.data ?? []) as Member[];
}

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
  const people = await members(admin);
  const langOfUser = new Map<string, Lang>(people.map((p) => [p.id, langOf(p.locale)]));
  const langFor = (uid: string): Lang => langOfUser.get(uid) ?? 'en';

  if (job === 'daily') {
    const today = nyDay();
    const { data: logged } = await admin.from('money_entries').select('user_id').eq('day', today);
    const done = new Set((logged ?? []).map((e) => e.user_id as string));
    for (const uid of players) {
      if (done.has(uid)) continue;
      sent += await pushToUser(admin, uid, {
        ...cronText(langFor(uid)).daily,
        url: '/?tab=bank',
        tag: 'daily-money',
      });
    }
    // tomorrow on the calendar, one push per person (the calendar must never stop the money reminder)
    try {
      const tomorrow = tomorrowOf(today);
      const [{ data: crews }, { data: plans }] = await Promise.all([
        admin.from('crews').select('id, started_on'),
        admin.from('events').select('crew_id, title, day, at_time, yearly').or(`day.eq.${tomorrow},yearly.is.true`),
      ]);
      const subscribed = new Set(players);
      for (const c of crews ?? []) {
        const ours = ((plans ?? []) as (PlanRow & { crew_id: string })[]).filter((p) => p.crew_id === c.id);
        for (const m of people.filter((x) => x.crew_id === c.id && subscribed.has(x.id))) {
          const lang = langFor(m.id);
          const lines = remindersFor(ours, c.started_on as string | null, tomorrow, lang);
          if (!lines.length) break; // the same plans for both of them, whatever the language
          sent += await pushToUser(admin, m.id, {
            title: cronText(lang).tomorrow,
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
    for (const uid of players) {
      sent += await pushToUser(admin, uid, {
        ...cronText(langFor(uid)).monthly(),
        url: '/?tab=bank',
        tag: 'monthly-recap',
      });
    }
  } else {
    return send(res, 400, { error: 'Unknown job' });
  }
  return send(res, 200, { job, sent });
}
