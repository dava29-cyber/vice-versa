// Hourly: confirmed reminders that are due go out as a push with a fixed text; no model is asked.
// Daily: V's talks and reminders are cleared after the days their people chose (v_prune).
// Runs only when the server has V_ENABLED=1, so the live database without V's tables is never touched.
import type { SupabaseClient } from '@supabase/supabase-js';
import { pushToUser } from '../push.js';
import { personaOf } from './turn.js';
import { reminderPush } from './reminders.js';
import type { Lang } from './types.js';

const langOf = (s: unknown): Lang => (['en', 'uk', 'ru'].includes(String(s).slice(0, 2)) ? String(s).slice(0, 2) as Lang : 'en');

export async function deliverReminders(admin: SupabaseClient, now = new Date()): Promise<number> {
  const { data: due, error } = await admin.from('v_reminders').select('id, user_id, text')
    .is('sent_at', null).is('cancelled_at', null).lte('due_at', now.toISOString()).limit(200);
  if (error) { console.error('v_reminders', 'read'); return 0; }
  let sent = 0;
  for (const r of due ?? []) {
    // claim it first: a second run of the same hour finds it sent and skips it
    const { data: claimed } = await admin.from('v_reminders').update({ sent_at: now.toISOString() })
      .eq('id', r.id).is('sent_at', null).select('id');
    if (!claimed?.length) continue;
    const [{ data: who }, { data: prefs }, { data: v }] = await Promise.all([
      admin.from('profiles').select('locale').eq('id', r.user_id).maybeSingle(),
      admin.from('notification_prefs').select('preview').eq('user_id', r.user_id).maybeSingle(),
      admin.from('v_settings').select('look').eq('user_id', r.user_id).maybeSingle(),
    ]);
    const text = reminderPush(langOf(who?.locale), prefs?.preview === 'full', String(r.text), personaOf(v?.look).name);
    sent += await pushToUser(admin, r.user_id as string, { ...text, url: '/?tab=phone&v', tag: `v-reminder-${r.id}` });
  }
  return sent;
}

export async function pruneV(admin: SupabaseClient): Promise<void> {
  const { error } = await admin.rpc('v_prune');
  if (error) console.error('v_prune', 'failed');
}
