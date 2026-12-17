// Scheduled by Vercel (see "crons" in vercel.json):
//   /api/cron?job=daily    every evening: reminds players who haven't logged today's money yet,
//                          and tells each couple what is on their calendar tomorrow
//   /api/cron?job=monthly  on the 1st: tells everyone their monthly recap is ready
//   /api/cron?job=hourly   once in every UTC hour: the same two reminders, each by the person's own clock
//                          (evening in their 20:00 hour, recap on their 1st at 10:00), to-dos due today and bills due today or
//                          tomorrow at 9:00; reminder_log stops repeats.
//                          The two jobs above stay for running by hand. At 09 UTC (night in the US) it also prunes
//                          feed lines older than 90 days (activity_prune). With V_ENABLED=1 it also sends V's due
//                          reminders every hour (fixed text, no model) and prunes V's talks at 09 UTC (v_prune).
import type { IncomingMessage, ServerResponse } from 'node:http';
import { adminClient, nyDay, pushToUser, serverConfigError } from './_lib/push.js';
import { deliverReminders, pruneV } from './_lib/v/deliver.js';
import { cronText, langOf, type Lang } from './_lib/pushText.js';
import { remindersFor, tomorrowOf, type PlanRow } from './_lib/calendar.js';
import { dueKinds } from './_lib/schedule.js';
import { billLines, type BillRow } from './_lib/bills.js';
import { taskLines, type TaskRow } from './_lib/tasks.js';

type Admin = ReturnType<typeof adminClient>;
type Member = { id: string; crew_id: string | null; locale?: string | null; time_zone?: string | null };

/** Every player with a crew, and the language each one reads. Before the locale column exists, everyone reads English. */
async function members(admin: Admin): Promise<Member[]> {
  const withZone = await admin.from('profiles').select('id, crew_id, locale, time_zone');
  if (!withZone.error) return (withZone.data ?? []) as Member[];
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
  } else if (job === 'hourly') {
    sent = await hourly(admin, players, people, langFor);
    // V's confirmed reminders, only where V is set up (its tables exist); never asks a model
    if (process.env.V_ENABLED === '1') {
      try { sent += await deliverReminders(admin); } catch { console.error('v reminders failed'); }
    }
    // once a day, a quiet hour: feed lines older than 90 days go (the feed is news, not an archive)
    if (new Date().getUTCHours() === 9) {
      const { error } = await admin.rpc('activity_prune');
      if (error) console.error('activity_prune', error.message);
      if (process.env.V_ENABLED === '1') await pruneV(admin);
    }
  } else {
    return send(res, 400, { error: 'Unknown job' });
  }
  return send(res, 200, { job, sent });
}

/** Mark a reminder as sent; false if it already was (Vercel can call a cron twice). */
async function claim(admin: Admin, uid: string, kind: 'daily' | 'monthly' | 'bills' | 'tasks', day: string): Promise<boolean> {
  const { error } = await admin.from('reminder_log').insert({ user_id: uid, kind, day });
  if (!error) return true;
  if (error.code === '23505') return false;
  console.error('reminder_log', error.message); // better a rare repeat than a silent evening
  return true;
}

async function hourly(admin: Admin, players: string[], people: Member[], langFor: (uid: string) => Lang): Promise<number> {
  const now = new Date();
  const byId = new Map(people.map((p) => [p.id, p]));
  const due = players.map((uid) => ({ uid, ...dueKinds(now, byId.get(uid)?.time_zone) }));
  let sent = 0;

  const evening = due.filter((d) => d.daily);
  if (evening.length) {
    const days = [...new Set(evening.map((d) => d.daily as string))];
    const tomorrows = [...new Set(days.map(tomorrowOf))];
    const [{ data: logged }, { data: crews }, { data: plans }] = await Promise.all([
      admin.from('money_entries').select('user_id, day').in('day', days),
      admin.from('crews').select('id, started_on'),
      admin.from('events').select('crew_id, title, day, at_time, yearly').or(`day.in.(${tomorrows.join(',')}),yearly.is.true`),
    ]);
    const done = new Set((logged ?? []).map((e) => `${e.user_id}|${e.day}`));
    const startedOn = new Map((crews ?? []).map((c) => [c.id as string, c.started_on as string | null]));
    for (const d of evening) {
      const day = d.daily as string;
      if (!(await claim(admin, d.uid, 'daily', day))) continue;
      const lang = langFor(d.uid);
      if (!done.has(`${d.uid}|${day}`)) {
        sent += await pushToUser(admin, d.uid, { ...cronText(lang).daily, url: '/?tab=bank', tag: 'daily-money' });
      }
      try { // the calendar must never stop the money reminder
        const crew = byId.get(d.uid)?.crew_id;
        if (!crew) continue;
        const tomorrow = tomorrowOf(day);
        const ours = ((plans ?? []) as (PlanRow & { crew_id: string })[]).filter((p) => p.crew_id === crew);
        const lines = remindersFor(ours, startedOn.get(crew) ?? null, tomorrow, lang);
        if (lines.length) {
          sent += await pushToUser(admin, d.uid, { title: cronText(lang).tomorrow, body: lines.join('\n'), url: '/?calendar', tag: `calendar-${tomorrow}` });
        }
      } catch (e) {
        console.error('calendar reminder failed', e);
      }
    }
  }

  for (const d of due.filter((x) => x.monthly)) {
    const day = d.monthly as string;
    if (!(await claim(admin, d.uid, 'monthly', day))) continue;
    // noon UTC of the person's 1st names the month that just ended, wherever they are
    sent += await pushToUser(admin, d.uid, { ...cronText(langFor(d.uid)).monthly(new Date(`${day}T12:00:00Z`)), url: '/?tab=bank', tag: 'monthly-recap' });
  }

  // 9:00 local: shared bills and your own, due today or tomorrow (only those with reminders on)
  const morning = due.filter((x) => x.bills);
  if (morning.length) {
    try {
      const { data: rows, error } = await admin.from('recurring')
        .select('id, crew_id, owner, kind, name, amount, cadence, first_due, end_day, paid_through, remind')
        .eq('remind', true).eq('kind', 'spent');
      if (error) throw error; // before the Finance 2.0 migration there is no such table: nothing to remind
      for (const d of morning) {
        const member = byId.get(d.uid);
        const day = d.bills as string;
        if (!member?.crew_id) continue;
        const lang = langFor(d.uid);
        const lines = billLines((rows ?? []) as BillRow[], member, day, lang);
        if (!lines.length || !(await claim(admin, d.uid, 'bills', day))) continue;
        sent += await pushToUser(admin, d.uid, { title: cronText(lang).bills.title, body: lines.join('\n'), url: '/?tab=bank&bank=bills', tag: `bills-${day}` });
      }
    } catch (e) {
      console.error('bill reminders skipped', e);
    }
    // and the to-dos due today that have a reminder on
    try {
      const { data: rows, error } = await admin.from('tasks')
        .select('id, crew_id, assignee, title, due_day, at_time, remind, done_at, list_id, mission_id')
        .eq('remind', true).is('done_at', null).is('list_id', null).not('due_day', 'is', null);
      if (error) throw error; // before the planner migration there is no such table: nothing to remind
      for (const d of morning) {
        const member = byId.get(d.uid);
        const day = d.bills as string;
        if (!member?.crew_id) continue;
        const lang = langFor(d.uid);
        const lines = taskLines((rows ?? []) as TaskRow[], member, day, lang);
        if (!lines.length || !(await claim(admin, d.uid, 'tasks', day))) continue;
        sent += await pushToUser(admin, d.uid, { title: cronText(lang).todos, body: lines.join('\n'), url: '/?tab=jobs&plan', tag: `tasks-${day}` });
      }
    } catch (e) {
      console.error('to-do reminders skipped', e);
    }
  }
  return sent;
}
