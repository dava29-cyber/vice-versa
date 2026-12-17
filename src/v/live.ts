// V with the real database. Every read and write goes through the person's own session, so the database's
// rules decide what they can see; V's own lines are written only by /api/v. Turned on in the app only with
// VITE_V_ENABLED=1, after the V migration is applied (see docs/companion/providers.md).
import type { SupabaseClient } from '@supabase/supabase-js';
import { parseLook } from '../art/vAvatar';
import type { AskResult, HistoryDays, VBackend, VCrew, VMsg, VReminder, VSettings, VThread } from './types';

type Err = { message: string; code?: string } | null;
function check<T>(r: { data: T; error: Err }): T {
  if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code });
  return r.data;
}

export function createVLive(sb: SupabaseClient, ctx: { me: () => Promise<string>; crewId: () => Promise<string | null> }): VBackend {
  const msgCols = 'id, thread_id, role, author, body, to_v, card, status, created_at';
  return {
    demo: false,
    async available() {
      try {
        const r = await fetch('/api/v', { cache: 'no-store' });
        return r.ok && (await r.json()).on === true;
      } catch { return false; } // offline: hide V rather than show one that can't answer
    },
    async settings(): Promise<VSettings> {
      const uid = await ctx.me();
      const row = check(await sb.from('v_settings').select('enabled, consent_at, history_days, look').eq('user_id', uid).maybeSingle());
      return row ? { ...row, history_days: row.history_days as HistoryDays, look: row.look ? parseLook(row.look) : null } : { enabled: false, consent_at: null, history_days: 30, look: null };
    },
    async saveSettings(patch) {
      const uid = await ctx.me();
      const { consent, ...rest } = patch;
      const row = { ...rest, ...(consent ? { consent_at: new Date().toISOString() } : {}) };
      const existing = check(await sb.from('v_settings').select('user_id').eq('user_id', uid).maybeSingle());
      if (existing) check(await sb.from('v_settings').update(row).eq('user_id', uid));
      else check(await sb.from('v_settings').insert({ user_id: uid, ...row }));
    },
    async crew(): Promise<VCrew | null> {
      const crew = await ctx.crewId();
      if (!crew) return null;
      const row = check(await sb.from('v_crew').select('look, history_days, updated_by').eq('crew_id', crew).maybeSingle());
      return row ? { look: row.look ? parseLook(row.look) : null, history_days: row.history_days as HistoryDays, updated_by: row.updated_by } : null;
    },
    async saveCrew(patch) {
      const crew = await ctx.crewId();
      if (!crew) throw new Error('Join a crew first');
      const existing = check(await sb.from('v_crew').select('crew_id').eq('crew_id', crew).maybeSingle());
      if (existing) check(await sb.from('v_crew').update(patch).eq('crew_id', crew));
      else check(await sb.from('v_crew').insert({ crew_id: crew, ...patch }));
    },
    async shared() {
      const crew = await ctx.crewId();
      if (!crew) return { agreed: [], on: false };
      const rows = check(await sb.from('v_shared_consent').select('user_id').eq('crew_id', crew));
      const on = check(await sb.rpc('v_shared_on', { c: crew })) === true;
      return { agreed: (rows ?? []).map((r) => r.user_id as string), on };
    },
    async setSharedConsent(on) {
      const uid = await ctx.me();
      const crew = await ctx.crewId();
      if (!crew) throw new Error('Join a crew first');
      if (on) {
        const r = await sb.from('v_shared_consent').insert({ crew_id: crew, user_id: uid });
        if (r.error && r.error.code !== '23505') check(r);
      } else check(await sb.from('v_shared_consent').delete().eq('user_id', uid));
    },
    async threads() {
      return check(await sb.from('v_threads').select('id, kind, owner, crew_id, title, created_at, last_at').order('last_at', { ascending: false })) as VThread[];
    },
    async newThread(kind) {
      const uid = await ctx.me();
      if (kind === 'shared') {
        const crew = await ctx.crewId();
        const existing = check(await sb.from('v_threads').select('id, kind, owner, crew_id, title, created_at, last_at').eq('kind', 'shared').limit(1).maybeSingle());
        if (existing) return existing as VThread;
        return check(await sb.from('v_threads').insert({ kind, crew_id: crew }).select('id, kind, owner, crew_id, title, created_at, last_at').single()) as VThread;
      }
      return check(await sb.from('v_threads').insert({ kind, owner: uid }).select('id, kind, owner, crew_id, title, created_at, last_at').single()) as VThread;
    },
    async deleteThread(id) { check(await sb.from('v_threads').delete().eq('id', id)); },
    async messages(threadId) {
      const rows = check(await sb.from('v_messages').select(msgCols).eq('thread_id', threadId).order('created_at', { ascending: true }).limit(200));
      return rows as VMsg[];
    },
    async send(threadId, body, toV) {
      const uid = await ctx.me();
      const row = { thread_id: threadId, role: 'user', author: uid, body: body.trim(), to_v: toV, client_id: crypto.randomUUID() };
      return check(await sb.from('v_messages').insert(row).select(msgCols).single()) as VMsg;
    },
    async ask(threadId, o, onDelta, signal): Promise<AskResult> {
      const { data } = await sb.auth.getSession();
      const token = data.session?.access_token;
      if (!token) return { ok: false, code: 'signed_out' };
      let res: Response;
      try {
        res = await fetch('/api/v', {
          method: 'POST', signal,
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ thread_id: threadId, regenerate: !!o.regenerate, lang: o.lang }),
        });
      } catch {
        return signal.aborted ? { ok: true, id: null, status: 'stopped', card: null, nearCap: false } : { ok: false, code: 'network' };
      }
      if (!res.ok || !res.body) {
        const j = await res.json().catch(() => ({}));
        return { ok: false, code: String((j as { error?: string }).error ?? res.status) };
      }
      const reader = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let end: AskResult = { ok: false, code: 'network' };
      try {
        for (;;) {
          const { value, done } = await reader.read();
          if (done) break;
          buf += dec.decode(value, { stream: true });
          let i;
          while ((i = buf.indexOf('\n')) >= 0) {
            const line = buf.slice(0, i);
            buf = buf.slice(i + 1);
            if (!line.trim()) continue;
            const e = JSON.parse(line);
            if (e.t === 'delta') onDelta(String(e.text));
            else if (e.t === 'done') end = { ok: true, id: e.id, status: e.status, card: e.card, nearCap: !!e.near_cap };
            else if (e.t === 'error') end = { ok: false, code: String(e.code) };
          }
        }
      } catch {
        if (signal.aborted) return { ok: true, id: null, status: 'stopped', card: null, nearCap: false };
        return { ok: false, code: 'network' };
      }
      return end;
    },
    async reminders() {
      return check(await sb.from('v_reminders').select('id, message_id, text, due_at, sent_at, cancelled_at').order('due_at')) as VReminder[];
    },
    async confirmReminder(m) {
      if (!m.card) return;
      const uid = await ctx.me();
      const r = await sb.from('v_reminders').insert({ user_id: uid, thread_id: m.thread_id, message_id: m.id, text: m.card.text, due_at: m.card.due_at });
      if (r.error && r.error.code !== '23505') check(r);
    },
    async cancelReminder(id) { check(await sb.from('v_reminders').update({ cancelled_at: new Date().toISOString() }).eq('id', id)); },
    subscribe(on) {
      const ch = sb.channel('v-' + Math.random().toString(36).slice(2));
      for (const table of ['v_messages', 'v_threads', 'v_shared_consent', 'v_crew']) ch.on('postgres_changes', { event: '*', schema: 'public', table }, () => on());
      ch.subscribe();
      return () => { void sb.removeChannel(ch); };
    },
    async deleteAll() {
      const uid = await ctx.me();
      check(await sb.from('v_threads').delete().eq('kind', 'personal').eq('owner', uid));
      check(await sb.from('v_reminders').delete().eq('user_id', uid));
      check(await sb.from('v_shared_consent').delete().eq('user_id', uid));
      check(await sb.from('v_settings').delete().eq('user_id', uid));
    },
  };
}
