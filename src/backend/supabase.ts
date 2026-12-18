import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Backend, Session } from './types';
import { createVLive } from '../v/live';
import type { GameMatch } from '../arcade/types';
import type { Budget, CalEvent, Crew, Gift, GoalMove, Mission, MoneyCategoryRow, MoneyEntry, Profile, Recurring, SavingsGoal, SavingsSnapshot, Task, TaskList, FutureGoal, Decision, DecisionOption, DecisionAnswer, Memory, World, Activity, NotificationPrefs, ChatMessage, ChatReaction, ChatRead } from '../game/types';
import { DEFAULT_PREFS } from '../game/types';

const CREW_TABLES = [
  'missions', 'shop_items', 'purchases', 'daily_completions', 'money_entries', 'profiles', 'places', 'gifts', 'savings_snapshots',
  'room_items', 'game_matches', 'events', 'money_categories', 'budgets', 'recurring', 'savings_goals', 'goal_moves', 'tasks', 'task_lists', 'future_goals', 'decisions', 'decision_options', 'memories', 'activity',
] as const;

export function createSupabaseBackend(url: string, anonKey: string): Backend {
  const sb: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  const urlCache = new Map<string, { url: string; exp: number }>();

  const toSession = (u: { id: string; email?: string } | null | undefined): Session | null =>
    u ? { userId: u.id, email: u.email ?? '' } : null;

  async function uid(): Promise<string> {
    const { data, error } = await sb.auth.getSession();
    if (error) throw Object.assign(new Error(error.message), { code: (error as { code?: string }).code });
    if (!data.session) throw new Error('Not signed in');
    return data.session.user.id;
  }

  async function crewId(): Promise<string> {
    const p = await backend.myProfile();
    if (!p?.crew_id) throw new Error('Join a crew first');
    return p.crew_id;
  }

  /** Keep the Postgres code with the message, so the UI can tell our own rule messages from plumbing. */
  const fail = (e: { message: string; code?: string }) => Object.assign(new Error(e.message), { code: e.code });
  function check<T>(res: { data: T; error: { message: string; code?: string } | null }): T {
    if (res.error) throw fail(res.error);
    return res.data;
  }

  const backend: Backend = {
    mode: 'live',
    // V stays hidden in the live app until its tables exist and the owner turns it on for this build
    v: import.meta.env.VITE_V_ENABLED === '1' ? createVLive(sb, { me: uid, crewId: async () => (await backend.myProfile())?.crew_id ?? null }) : null,

    async getSession() {
      const { data, error } = await sb.auth.getSession();
      if (error) throw fail(error); // e.g. the token refresh had no signal: the store shows "offline"
      return toSession(data.session?.user);
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, s) => cb(toSession(s?.user)));
      return () => data.subscription.unsubscribe();
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw fail(error);
    },
    async signUp(email, password, name, invite) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name, invite: invite.trim().toUpperCase() }, emailRedirectTo: location.origin } });
      if (error) throw fail(error);
      return { needsConfirm: !data.session };
    },
    async resetPassword(email) {
      const { error } = await sb.auth.resetPasswordForEmail(email, { redirectTo: `${location.origin}/?reset=1` });
      if (error) throw fail(error);
    },
    async updatePassword(password) {
      const { error } = await sb.auth.updateUser({ password });
      if (error) throw fail(error);
    },
    async signOut() {
      await sb.auth.signOut();
    },

    async myProfile() {
      const id = await uid();
      return check(await sb.from('profiles').select('*').eq('id', id).maybeSingle()) as Profile | null;
    },
    async createCrew(name, startedOn, rule, beta) {
      check(await sb.rpc('create_crew', { crew_name: name, started: startedOn, rule, beta: beta?.trim().toUpperCase() || null }));
    },
    async leaveCrew() {
      // my photos first (the storage API must remove the files; the database can't); the couple's rule decides which
      const paths = check(await sb.rpc('my_photo_paths', { keep_for_partner: false })) as string[] | null;
      for (let i = 0; i < (paths ?? []).length; i += 100) {
        const { error } = await sb.storage.from('photos').remove((paths as string[]).slice(i, i + 100));
        if (error) throw error;
      }
      check(await sb.rpc('leave_crew'));
    },
    async setAfterBreakup(rule) {
      check(await sb.rpc('set_after_breakup', { rule }));
    },
    async sendFeedback(body) {
      check(await sb.rpc('send_feedback', { body, app_version: __BUILD__ }));
    },
    async markSeen() {
      check(await sb.rpc('mark_seen'));
    },
    async joinCrew(code) {
      const data = check(await sb.rpc('join_crew', { code }));
      // a wrong or full code comes back empty (the server keeps count of wrong guesses)
      if (!(data as { id?: string } | null)?.id) throw new Error('That code doesn’t work. Check it with your partner.');
    },
    async load() {
      const me = await backend.myProfile();
      if (!me?.crew_id) return null;
      const cid = me.crew_id;
      // one round trip for everything, including the sealed content the server lets only its author read
      // (my own secret missions and surprise gifts)
      const [crew, profiles, missions, shop, purchases, dailies, money, places, gifts, savings, room, games, events, missionSecrets, giftSecrets,
        categories, budgets, recurring, goals, goalMoves, tasks, lists, futures, decisions, decisionOptions, decisionAnswers, memories, activity] = await Promise.all([
        sb.from('crews').select('*').eq('id', cid).single(),
        sb.from('profiles').select('*').eq('crew_id', cid).order('created_at'),
        sb.from('missions').select('*').eq('crew_id', cid).order('created_at', { ascending: false }),
        sb.from('shop_items').select('*').eq('crew_id', cid).order('price'),
        sb.from('purchases').select('*').eq('crew_id', cid).order('created_at', { ascending: false }),
        sb.from('daily_completions').select('*').eq('crew_id', cid),
        sb.from('money_entries').select('*').eq('crew_id', cid).order('created_at'),
        sb.from('places').select('*').eq('crew_id', cid).order('created_at'),
        sb.from('gifts').select('*').eq('crew_id', cid).order('created_at'),
        sb.from('savings_snapshots').select('*').eq('crew_id', cid).order('day'),
        sb.from('room_items').select('*').eq('crew_id', cid).order('created_at'),
        sb.from('game_matches').select('*').eq('crew_id', cid).order('updated_at', { ascending: false }).limit(80),
        sb.from('events').select('*').eq('crew_id', cid).order('day'),
        sb.from('mission_secrets').select('*').eq('crew_id', cid),
        sb.from('gift_secrets').select('*').eq('crew_id', cid),
        sb.from('money_categories').select('*').eq('crew_id', cid).order('created_at'),
        sb.from('budgets').select('*').eq('crew_id', cid).order('created_at'),
        sb.from('recurring').select('*').eq('crew_id', cid).order('created_at'),
        sb.from('savings_goals').select('*').eq('crew_id', cid).order('created_at'),
        sb.from('goal_moves').select('*').eq('crew_id', cid).order('day'),
        sb.from('tasks').select('*').eq('crew_id', cid).order('created_at'),
        sb.from('task_lists').select('*').eq('crew_id', cid).order('created_at'),
        sb.from('future_goals').select('*').eq('crew_id', cid).order('created_at'),
        sb.from('decisions').select('*').eq('crew_id', cid).order('created_at'),
        sb.from('decision_options').select('*').eq('crew_id', cid).order('created_at'),
        // the server returns your own answers, and your partner's only once you have both answered
        sb.from('decision_answers').select('*').eq('crew_id', cid),
        sb.from('memories').select('*').eq('crew_id', cid).order('day', { ascending: false }),
        // my notifications only (the server keeps them to me)
        sb.from('activity').select('*').eq('recipient', me.id).order('updated_at', { ascending: false }).limit(200),
      ]);
      // Finance 2.0 tables load on their own: before their migration they are simply empty
      const soft = <T,>(r: { data: unknown; error: unknown }, num: (x: T) => T = (x) => x): T[] => (r.error ? [] : ((r.data ?? []) as T[]).map(num));
      const ms = new Map((check(missionSecrets) as { mission_id: string; title: string; briefing: string; objectives: Mission['objectives']; place_name: string; reward_text: string }[]).map((x) => [x.mission_id, x]));
      const gs = new Map((check(giftSecrets) as { gift_id: string; text: string }[]).map((x) => [x.gift_id, x.text]));
      const c = check(crew) as Crew;
      return {
        crew: {
          ...c,
          monthly_goal: c.monthly_goal == null ? null : Number(c.monthly_goal),
          savings_goal: c.savings_goal == null ? null : Number(c.savings_goal),
          savings_goal_label: c.savings_goal_label ?? '',
        },
        profiles: check(profiles) as Profile[],
        missions: (check(missions) as Mission[]).map((m) => {
          const x = ms.get(m.id);
          return x && !m.unlocked_at
            ? { ...m, title: x.title, briefing: x.briefing, objectives: x.objectives, place_name: x.place_name, reward_text: x.reward_text }
            : m;
        }),
        shop: check(shop),
        purchases: check(purchases),
        dailies: check(dailies),
        money: (check(money) as MoneyEntry[]).map((e) => ({ ...e, amount: Number(e.amount) })),
        places: check(places),
        gifts: (check(gifts) as Gift[]).map((g) => (gs.has(g.id) && !g.text ? { ...g, text: gs.get(g.id) as string } : g)),
        savings: (check(savings) as SavingsSnapshot[]).map((x) => ({ ...x, balance: Number(x.balance) })),
        room: check(room),
        games: games.error ? [] : (games.data as GameMatch[]), // the arcade must never keep the rest of the app from loading
        events: events.error ? [] : (events.data as CalEvent[]), // nor the calendar
        categories: soft<MoneyCategoryRow>(categories),
        budgets: soft<Budget>(budgets, (b) => ({ ...b, amount: Number(b.amount) })),
        recurring: soft<Recurring>(recurring, (r) => ({ ...r, amount: Number(r.amount) })),
        goals: soft<SavingsGoal>(goals, (g) => ({ ...g, target: Number(g.target) })),
        goalMoves: soft<GoalMove>(goalMoves, (m) => ({ ...m, amount: Number(m.amount) })),
        tasks: soft<Task>(tasks),
        lists: soft<TaskList>(lists),
        futures: soft<FutureGoal>(futures),
        decisions: soft<Decision>(decisions),
        decisionOptions: soft<DecisionOption>(decisionOptions, (o) => ({ ...o, cost: o.cost == null ? null : Number(o.cost) })),
        decisionAnswers: soft<DecisionAnswer>(decisionAnswers, (a) => ({ ...a, max_cost: a.max_cost == null ? null : Number(a.max_cost) })),
        memories: soft<Memory>(memories, (m) => ({ ...m, photos: m.photos ?? [] })),
        activity: soft<Activity>(activity),
      } as World;
    },
    subscribe(cid, cb) {
      const ch = sb.channel('crew-' + cid);
      for (const table of CREW_TABLES) {
        for (const event of ['INSERT', 'UPDATE'] as const) {
          ch.on('postgres_changes', { event, schema: 'public', table, filter: `crew_id=eq.${cid}` }, (p) => cb(undefined, { table, id: String((p.new as { id?: string })?.id ?? '') }));
        }
      }
      // Supabase sends DELETE events to everyone without checking row rules, so we never listen for them.
      // Each delete leaves a note in deleted_rows instead, and only our couple can read those notes.
      ch.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'deleted_rows', filter: `crew_id=eq.${cid}` }, (p) => cb(String((p.new as { row_id?: string })?.row_id ?? '')));
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'crews', filter: `id=eq.${cid}` }, () => cb());
      // After a dropped connection (phone asleep, tunnel), catch up on whatever was missed.
      let joined = false;
      ch.subscribe((status) => {
        if (status === 'SUBSCRIBED') { if (joined) cb(); joined = true; }
      });
      return () => {
        sb.removeChannel(ch);
      };
    },

    async insertMission(m) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      return check(
        await sb.from('missions').insert({ ...m, crew_id: cid, created_by: id }).select().single(),
      ) as Mission;
    },
    async patchMission(id, patch) {
      check(await sb.from('missions').update(patch).eq('id', id));
    },
    async deleteMission(id) {
      check(await sb.from('missions').delete().eq('id', id));
    },
    async tickObjective(id, objective, done) {
      check(await sb.rpc('tick_objective', { mission: id, objective, done }));
    },
    async revealMission(id, at) {
      check(await sb.rpc('reveal_mission', { mission: id, at_lat: at?.lat ?? null, at_lng: at?.lng ?? null }));
    },
    async updateProfile(patch) {
      const id = await uid();
      const { crew_id: _ignored, id: _id, ...safe } = patch;
      check(await sb.from('profiles').update(safe).eq('id', id));
    },
    async updateCrew(patch) {
      check(await sb.from('crews').update(patch).eq('id', await crewId()));
    },
    async deleteAccount(keepForPartner) {
      // my photos first (the storage API must remove the files; the database can't), then the account.
      // Keeping for the partner, photos still in what stays (proofs, memories, the frame) are not listed.
      const paths = check(await sb.rpc('my_photo_paths', { keep_for_partner: keepForPartner })) as string[] | null;
      for (let i = 0; i < (paths ?? []).length; i += 100) {
        const { error } = await sb.storage.from('photos').remove((paths as string[]).slice(i, i + 100));
        if (error) throw error;
      }
      check(await sb.rpc('delete_my_account', { keep_for_partner: keepForPartner }));
      await sb.auth.signOut().catch(() => {}); // the session is already gone with the account
    },

    async uploadPhoto(blob) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      const path = `${cid}/${id}/${crypto.randomUUID()}.jpg`;
      const { error } = await sb.storage.from('photos').upload(path, blob, {
        contentType: blob.type || 'image/jpeg',
        cacheControl: '31536000',
      });
      if (error) throw fail(error);
      return path;
    },
    async photoUrl(path) {
      const hit = urlCache.get(path);
      if (hit && hit.exp > Date.now()) return hit.url;
      const { data, error } = await sb.storage.from('photos').createSignedUrl(path, 60 * 60 * 24);
      if (error || !data) throw new Error(error?.message ?? 'Photo unavailable');
      urlCache.set(path, { url: data.signedUrl, exp: Date.now() + 60 * 60 * 23 * 1000 });
      return data.signedUrl;
    },

    async addShopItem(item) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      check(await sb.from('shop_items').insert({ ...item, crew_id: cid, owner: id }));
    },
    async deleteShopItem(id) {
      check(await sb.from('shop_items').delete().eq('id', id));
    },
    async buyItem(itemId) {
      check(await sb.rpc('buy_item', { item: itemId }));
    },
    async redeem(purchaseId) {
      check(await sb.rpc('redeem_purchase', { purchase: purchaseId }));
    },
    async completeDaily(day, challengeKey) {
      check(await sb.rpc('complete_daily', { day, challenge: challengeKey }));
    },

    async addMoney(e) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      check(await sb.from('money_entries').insert({ ...e, crew_id: cid, user_id: id }));
    },
    async updateMoney(id, patch) {
      check(await sb.from('money_entries').update(patch).eq('id', id));
    },
    async deleteMoney(id) {
      check(await sb.from('money_entries').delete().eq('id', id));
    },

    async addPlace(pl) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      check(await sb.from('places').insert({ ...pl, crew_id: cid, user_id: id }));
    },
    async updatePlace(id, patch) {
      check(await sb.from('places').update(patch).eq('id', id));
    },
    async deletePlace(id) {
      check(await sb.from('places').delete().eq('id', id));
    },
    async addEvent(e) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      // the invitation columns only when inviting (a plain plan stays a plain insert)
      const { invitee, ...plain } = e;
      const row = check(await sb.from('events').insert({ ...plain, ...(invitee ? { invitee } : {}), crew_id: cid, created_by: id }).select('id').single()) as { id: string };
      return row.id;
    },
    async updateEvent(id, patch) {
      check(await sb.from('events').update(patch).eq('id', id));
    },
    async deleteEvent(id) {
      check(await sb.from('events').delete().eq('id', id));
    },
    async setGift(g) {
      check(await sb.rpc('set_gift', { recipient: g.recipient, achievement: g.achievement_id, gift_text: g.text, surprise: g.surprise }));
    },
    async deleteGift(id) {
      check(await sb.rpc('delete_gift', { gift: id }));
    },
    async unlockGift(id) {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || 'America/New_York';
      return String(check(await sb.rpc('unlock_gift', { gift: id, tz })) ?? '');
    },
    async redeemGift(id) {
      check(await sb.rpc('redeem_gift', { gift: id }));
    },
    async addSavings(s) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      check(await sb.from('savings_snapshots').insert({ ...s, crew_id: cid, user_id: id }));
    },
    async buyRoomItem(key) {
      check(await sb.rpc('buy_room_item', { item: key, tz: Intl.DateTimeFormat().resolvedOptions().timeZone }));
    },
    async placeRoomItem(key, placed) {
      check(await sb.rpc('place_room_item', { item: key, place: placed }));
    },
    async updateSavings(id, patch) {
      check(await sb.from('savings_snapshots').update(patch).eq('id', id));
    },
    async deleteSavings(id) {
      check(await sb.from('savings_snapshots').delete().eq('id', id));
    },

    async addCategory(c) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      return (check(await sb.from('money_categories').insert({ ...c, crew_id: cid, user_id: id }).select('id').single()) as { id: string }).id;
    },
    async updateCategory(id, patch) {
      check(await sb.from('money_categories').update(patch).eq('id', id));
    },
    async setBudget(b) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      let q = sb.from('budgets').select('id').eq('crew_id', cid);
      q = b.owner == null ? q.is('owner', null) : q.eq('owner', b.owner);
      q = b.category == null ? q.is('category', null) : q.eq('category', b.category);
      const found = check(await q.maybeSingle()) as { id: string } | null;
      if (found) check(await sb.from('budgets').update({ amount: b.amount, updated_at: new Date().toISOString() }).eq('id', found.id));
      else check(await sb.from('budgets').insert({ ...b, crew_id: cid, user_id: id }));
    },
    async deleteBudget(id) {
      check(await sb.from('budgets').delete().eq('id', id));
    },
    async addRecurring(r) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      return (check(await sb.from('recurring').insert({ ...r, crew_id: cid, user_id: id }).select('id').single()) as { id: string }).id;
    },
    async updateRecurring(id, patch) {
      check(await sb.from('recurring').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id));
    },
    async deleteRecurring(id) {
      check(await sb.from('recurring').delete().eq('id', id));
    },
    async settleRecurring(id, due, amount, paidOn, note = '') {
      check(await sb.rpc('settle_recurring', { rid: id, due, amount, paid_on: paidOn, note }));
    },
    async addGoal(g) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      return (check(await sb.from('savings_goals').insert({ ...g, crew_id: cid, user_id: id }).select('id').single()) as { id: string }).id;
    },
    async updateGoal(id, patch) {
      check(await sb.from('savings_goals').update({ ...patch, updated_at: new Date().toISOString() }).eq('id', id));
    },
    async deleteGoal(id) {
      check(await sb.from('savings_goals').delete().eq('id', id));
    },
    async addGoalMove(m) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      check(await sb.from('goal_moves').insert({ ...m, crew_id: cid, user_id: id }));
    },
    async deleteGoalMove(id) {
      check(await sb.from('goal_moves').delete().eq('id', id));
    },
    async addTask(t) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      return (check(await sb.from('tasks').insert({ ...t, crew_id: cid, created_by: id }).select('id').single()) as { id: string }).id;
    },
    async updateTask(id, patch) {
      check(await sb.from('tasks').update(patch).eq('id', id));
    },
    async deleteTasks(ids) {
      if (ids.length) check(await sb.from('tasks').delete().in('id', ids));
    },
    async completeTask(id, expect, onDay) {
      return String(check(await sb.rpc('complete_task', { tid: id, expect, on_day: onDay })));
    },
    async addList(l) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      return (check(await sb.from('task_lists').insert({ ...l, crew_id: cid, created_by: id }).select('id').single()) as { id: string }).id;
    },
    async updateList(id, patch) {
      check(await sb.from('task_lists').update(patch).eq('id', id));
    },
    async deleteList(id) {
      check(await sb.from('task_lists').delete().eq('id', id));
    },
    async addFuture(f) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      return (check(await sb.from('future_goals').insert({ ...f, crew_id: cid, created_by: id }).select('id').single()) as { id: string }).id;
    },
    async updateFuture(id, patch) {
      check(await sb.from('future_goals').update(patch).eq('id', id));
    },
    async deleteFuture(id) {
      check(await sb.from('future_goals').delete().eq('id', id));
    },
    async addMemory(m) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      return (check(await sb.from('memories').insert({ ...m, crew_id: cid, created_by: id }).select('id').single()) as { id: string }).id;
    },
    async updateMemory(id, patch) {
      check(await sb.from('memories').update(patch).eq('id', id));
    },
    async deleteMemory(id) {
      check(await sb.from('memories').delete().eq('id', id));
    },
    async addDecision(d) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      return (check(await sb.from('decisions').insert({ ...d, crew_id: cid, created_by: id }).select('id').single()) as { id: string }).id;
    },
    async updateDecision(id, patch) {
      check(await sb.from('decisions').update(patch).eq('id', id));
    },
    async deleteDecision(id) {
      check(await sb.from('decisions').delete().eq('id', id));
    },
    async addDecisionOption(o) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      return (check(await sb.from('decision_options').insert({ ...o, crew_id: cid, created_by: id }).select('id').single()) as { id: string }).id;
    },
    async updateDecisionOption(id, patch) {
      check(await sb.from('decision_options').update(patch).eq('id', id));
    },
    async deleteDecisionOption(id) {
      check(await sb.from('decision_options').delete().eq('id', id));
    },
    async saveDecisionAnswer(decisionId, a, sent) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      const fields = { ...a, submitted_at: sent ? new Date().toISOString() : null };
      const mine = check(await sb.from('decision_answers').select('id').eq('decision_id', decisionId).eq('user_id', id).maybeSingle()) as { id: string } | null;
      if (mine) check(await sb.from('decision_answers').update(fields).eq('id', mine.id));
      else check(await sb.from('decision_answers').insert({ ...fields, crew_id: cid, decision_id: decisionId, user_id: id }));
    },

    async inviteGame(kind, start) {
      return String(check(await sb.rpc('game_invite', { kind, start: start ?? {} })));
    },
    async answerGame(id, accept) {
      check(await sb.rpc('game_answer', { match: id, accept }));
    },
    async leaveGame(id) {
      check(await sb.rpc('game_leave', { match: id }));
    },
    async gameMove(id, atSeq, move, state, nextTurn, winner) {
      check(await sb.rpc('game_move', { match: id, at_seq: atSeq, move, new_state: state, next_turn: nextTurn, won: winner ?? null }));
    },
    async soloScore(kind, score) {
      check(await sb.rpc('game_solo', { kind, score }));
    },
    async seaPlace(id, ships) {
      check(await sb.rpc('sea_place', { match: id, ships }));
    },
    async seaFire(id, cell) {
      return check(await sb.rpc('sea_fire', { match: id, cell })) as never;
    },
    async seaFleets(id) {
      return (check(await sb.from('game_secrets').select('player, ships').eq('match_id', id)) ?? []) as never;
    },
    async getGame(id) {
      return check(await sb.from('game_matches').select('*').eq('id', id).maybeSingle()) as GameMatch | null;
    },
    watchGame(id, me, cb) {
      const ch = sb.channel('game-' + id, { config: { presence: { key: me } } });
      ch.on('postgres_changes', { event: 'UPDATE', schema: 'public', table: 'game_matches', filter: `id=eq.${id}` }, (p) => cb(p.new as GameMatch));
      ch.on('presence', { event: 'sync' }, () => {});
      const show = () => {
        if (document.visibilityState === 'visible') void ch.track({ at: Date.now() }).catch(() => {});
        else void ch.untrack().catch(() => {});
      };
      let joined = false;
      ch.subscribe((status) => {
        if (status !== 'SUBSCRIBED') return;
        show();
        // after a dropped connection, fetch what was missed
        if (joined) void backend.getGame(id).then((m) => m && cb(m)).catch(() => {});
        joined = true;
      });
      document.addEventListener('visibilitychange', show);
      return {
        stop: () => { document.removeEventListener('visibilitychange', show); void sb.removeChannel(ch); },
        here: (uid) => uid in ch.presenceState(),
      };
    },

    async savePushSubscription(sub) {
      const id = await uid();
      check(
        await sb.from('push_subscriptions').upsert(
          { user_id: id, endpoint: sub.endpoint, p256dh: sub.keys?.p256dh, auth: sub.keys?.auth },
          { onConflict: 'endpoint' },
        ),
      );
    },
    async markActivityRead(ids) {
      const q = sb.from('activity').update({ read_at: new Date().toISOString() }).is('read_at', null);
      check(await (ids === 'all' ? q.eq('recipient', await uid()) : q.in('id', ids)));
    },
    async getNotificationPrefs() {
      const { data } = await sb.from('notification_prefs').select('*').eq('user_id', await uid()).maybeSingle();
      if (!data) return { ...DEFAULT_PREFS };
      const { off, quiet, quiet_from, quiet_to, quiet_important, preview } = data as NotificationPrefs;
      return { off, quiet, quiet_from, quiet_to, quiet_important, preview };
    },
    async saveNotificationPrefs(p) {
      check(await sb.from('notification_prefs').upsert({ ...p, user_id: await uid(), updated_at: new Date().toISOString() }));
    },
    async answerInvite(eventId, yes, note) {
      check(await sb.from('events').update({ invite: yes ? 'yes' : 'no', invite_note: (note ?? '').slice(0, 140) }).eq('id', eventId));
    },
    async cancelInvite(eventId) {
      check(await sb.from('events').update({ invite: null, invitee: null }).eq('id', eventId));
    },
    async chatPage(before, limit = 50) {
      let q = sb.from('chat_messages').select('*').order('created_at', { ascending: false }).limit(limit);
      if (before) q = q.lt('created_at', before);
      const messages = (check(await q) as ChatMessage[]).reverse();
      const ids = messages.map((m) => m.id);
      const [reactions, reads] = await Promise.all([
        ids.length ? sb.from('chat_reactions').select('*').in('message_id', ids) : Promise.resolve({ data: [], error: null }),
        sb.from('chat_reads').select('*'),
      ]);
      return { messages, reactions: (check(reactions) ?? []) as ChatReaction[], reads: (check(reads) ?? []) as ChatRead[] };
    },
    async sendChat(m) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      const res = await sb.from('chat_messages').insert({ ...m, body: m.body ?? '', crew_id: cid, sender: id }).select().single();
      // sent before and the answer got lost: that message is the one
      if (res.error?.code === '23505') {
        return check(await sb.from('chat_messages').select('*').eq('sender', id).eq('client_id', m.client_id).single()) as ChatMessage;
      }
      return check(res) as ChatMessage;
    },
    async editChat(id, body) {
      check(await sb.from('chat_messages').update({ body }).eq('id', id));
    },
    async deleteChat(id) {
      const me = await uid();
      const row = check(await sb.from('chat_messages').select('media, sender').eq('id', id).maybeSingle()) as { media: string | null; sender: string | null } | null;
      if (row?.media && row.sender === me) {
        const { error } = await sb.storage.from('photos').remove([row.media]);
        if (error) throw fail(error);
      }
      check(await sb.from('chat_messages').update({ deleted_at: new Date().toISOString() }).eq('id', id));
    },
    async reactChat(id, emoji) {
      const me = await uid();
      if (!emoji) { check(await sb.from('chat_reactions').delete().eq('message_id', id).eq('user_id', me)); return; }
      // change the one I have, or add one (an upsert would also rewrite columns that are not mine to change)
      const changed = check(await sb.from('chat_reactions').update({ emoji }).eq('message_id', id).eq('user_id', me).select('id')) as unknown[];
      if (changed.length) return;
      const res = await sb.from('chat_reactions').insert({ message_id: id, user_id: me, crew_id: await crewId(), emoji });
      if (res.error?.code === '23505') check(await sb.from('chat_reactions').update({ emoji }).eq('message_id', id).eq('user_id', me));
      else check(res);
    },
    async markChatRead(at) {
      check(await sb.rpc('chat_mark_read', { at }));
    },
    async chatActive() {
      check(await sb.rpc('chat_active'));
    },
    async chatUnread() {
      return Number(check(await sb.rpc('chat_unread')) ?? 0);
    },
    async searchChat(q) {
      return (check(await sb.rpc('chat_search', { q, lim: 50 })) ?? []) as ChatMessage[];
    },
    async uploadChatMedia(blob, kind) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      const path = `${cid}/${id}/chat/${crypto.randomUUID()}.${kind === 'gif' ? 'gif' : 'jpg'}`;
      const { error } = await sb.storage.from('photos').upload(path, blob, {
        contentType: kind === 'gif' ? 'image/gif' : 'image/jpeg',
        cacheControl: '31536000',
      });
      if (error) throw fail(error);
      return path;
    },
    subscribeChat(cid, on) {
      const db = sb.channel('chat-db-' + cid);
      for (const table of ['chat_messages', 'chat_reactions', 'chat_reads']) {
        for (const event of ['INSERT', 'UPDATE'] as const) {
          db.on('postgres_changes', { event, schema: 'public', table, filter: `crew_id=eq.${cid}` }, () => on({ type: 'change', table }));
        }
      }
      // a reaction taken back leaves a note (delete events are never listened to, see subscribe)
      db.on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'deleted_rows', filter: `crew_id=eq.${cid}` }, (p) => {
        const tbl = String((p.new as { tbl?: string })?.tbl ?? '');
        if (tbl.startsWith('chat_')) on({ type: 'change', table: tbl });
      });
      let joined = false;
      db.subscribe((status) => { if (status === 'SUBSCRIBED') { if (joined) on({ type: 'change' }); joined = true; } });
      // "typing": a broadcast on the couple's private channel, which only the two of you may join (realtime.messages rules)
      const live = sb.channel('chat:' + cid, { config: { private: true, broadcast: { self: false } } });
      live.on('broadcast', { event: 'typing' }, (p) => {
        const user = String((p.payload as { user?: string })?.user ?? '');
        if (user) on({ type: 'typing', user });
      });
      live.subscribe();
      let me = '';
      void uid().then((id) => { me = id; }).catch(() => {});
      return {
        typing() { if (me) void live.send({ type: 'broadcast', event: 'typing', payload: { user: me } }); },
        off() { sb.removeChannel(db); sb.removeChannel(live); },
      };
    },
    async notify(to, title, body, url, tag) {
      try {
        const { data } = await sb.auth.getSession();
        if (!data.session) return;
        await fetch('/api/notify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${data.session.access_token}`,
          },
          // what is still sent from the app is missions, gifts and games
          body: JSON.stringify({ to, title, body, url, tag, category: 'play' }),
        });
      } catch {
        /* push is best-effort; realtime still updates the other phone when it is open */
      }
    },
  };
  return backend;
}
