import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Backend, Session } from './types';
import type { Crew, Mission, MoneyEntry, Profile, SavingsSnapshot, World } from '../game/types';

const CREW_TABLES = [
  'missions', 'shop_items', 'purchases', 'daily_completions', 'money_entries', 'profiles', 'places', 'gifts', 'savings_snapshots',
] as const;

export function createSupabaseBackend(url: string, anonKey: string): Backend {
  const sb: SupabaseClient = createClient(url, anonKey, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
  });
  const urlCache = new Map<string, { url: string; exp: number }>();

  const toSession = (u: { id: string; email?: string } | null | undefined): Session | null =>
    u ? { userId: u.id, email: u.email ?? '' } : null;

  async function uid(): Promise<string> {
    const { data } = await sb.auth.getSession();
    if (!data.session) throw new Error('Not signed in');
    return data.session.user.id;
  }

  async function crewId(): Promise<string> {
    const p = await backend.myProfile();
    if (!p?.crew_id) throw new Error('Join a crew first');
    return p.crew_id;
  }

  function check<T>(res: { data: T; error: { message: string } | null }): T {
    if (res.error) throw new Error(res.error.message);
    return res.data;
  }

  const backend: Backend = {
    mode: 'live',

    async getSession() {
      const { data } = await sb.auth.getSession();
      return toSession(data.session?.user);
    },
    onAuthChange(cb) {
      const { data } = sb.auth.onAuthStateChange((_e, s) => cb(toSession(s?.user)));
      return () => data.subscription.unsubscribe();
    },
    async signIn(email, password) {
      const { error } = await sb.auth.signInWithPassword({ email, password });
      if (error) throw new Error(error.message);
    },
    async signUp(email, password, name) {
      const { data, error } = await sb.auth.signUp({ email, password, options: { data: { name } } });
      if (error) throw new Error(error.message);
      return { needsConfirm: !data.session };
    },
    async signOut() {
      await sb.auth.signOut();
    },

    async myProfile() {
      const id = await uid();
      return check(await sb.from('profiles').select('*').eq('id', id).maybeSingle()) as Profile | null;
    },
    async createCrew(name, startedOn) {
      check(await sb.rpc('create_crew', { crew_name: name, started: startedOn }));
    },
    async joinCrew(code) {
      check(await sb.rpc('join_crew', { code }));
    },
    async load() {
      const me = await backend.myProfile();
      if (!me?.crew_id) return null;
      const cid = me.crew_id;
      const [crew, profiles, missions, shop, purchases, dailies, money, places, gifts, savings] = await Promise.all([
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
      ]);
      const c = check(crew) as Crew;
      return {
        crew: {
          ...c,
          monthly_goal: c.monthly_goal == null ? null : Number(c.monthly_goal),
          savings_goal: c.savings_goal == null ? null : Number(c.savings_goal),
          savings_goal_label: c.savings_goal_label ?? '',
        },
        profiles: check(profiles) as Profile[],
        missions: check(missions) as Mission[],
        shop: check(shop),
        purchases: check(purchases),
        dailies: check(dailies),
        money: (check(money) as MoneyEntry[]).map((e) => ({ ...e, amount: Number(e.amount) })),
        places: check(places),
        gifts: check(gifts),
        savings: (check(savings) as SavingsSnapshot[]).map((x) => ({ ...x, balance: Number(x.balance) })),
      } as World;
    },
    subscribe(cid, cb) {
      const ch = sb.channel('crew-' + cid);
      for (const table of CREW_TABLES) {
        ch.on('postgres_changes', { event: '*', schema: 'public', table, filter: `crew_id=eq.${cid}` }, cb);
      }
      ch.on('postgres_changes', { event: '*', schema: 'public', table: 'crews', filter: `id=eq.${cid}` }, cb);
      ch.subscribe();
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
    async updateProfile(patch) {
      const id = await uid();
      const { crew_id: _ignored, id: _id, ...safe } = patch;
      check(await sb.from('profiles').update(safe).eq('id', id));
    },
    async updateCrew(patch) {
      check(await sb.from('crews').update(patch).eq('id', await crewId()));
    },

    async uploadPhoto(blob) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      const path = `${cid}/${id}/${crypto.randomUUID()}.jpg`;
      const { error } = await sb.storage.from('photos').upload(path, blob, {
        contentType: blob.type || 'image/jpeg',
        cacheControl: '31536000',
      });
      if (error) throw new Error(error.message);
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
    async addPurchase(p) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      check(await sb.from('purchases').insert({ ...p, crew_id: cid, buyer: id }));
    },
    async redeem(purchaseId) {
      check(
        await sb.from('purchases')
          .update({ status: 'redeemed', redeemed_at: new Date().toISOString() })
          .eq('id', purchaseId),
      );
    },
    async completeDaily(d) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      check(await sb.from('daily_completions').insert({ ...d, crew_id: cid, user_id: id }));
    },

    async addMoney(e) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      check(await sb.from('money_entries').insert({ ...e, crew_id: cid, user_id: id }));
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
    async setGift(g) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      check(await sb.from('gifts').upsert(
        { ...g, crew_id: cid, giver: id }, // never touches unlocked_at / redeemed_at: an owed gift stays owed
        { onConflict: 'recipient,achievement_id' },
      ));
    },
    async deleteGift(id) {
      check(await sb.from('gifts').delete().eq('id', id));
    },
    async patchGift(id, patch) {
      check(await sb.from('gifts').update(patch).eq('id', id));
    },
    async addSavings(s) {
      const [id, cid] = await Promise.all([uid(), crewId()]);
      check(await sb.from('savings_snapshots').insert({ ...s, crew_id: cid, user_id: id }));
    },
    async deleteSavings(id) {
      check(await sb.from('savings_snapshots').delete().eq('id', id));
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
    async notify(to, title, body, url) {
      try {
        const { data } = await sb.auth.getSession();
        if (!data.session) return;
        await fetch('/api/notify', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${data.session.access_token}`,
          },
          body: JSON.stringify({ to, title, body, url }),
        });
      } catch {
        /* push is best-effort; realtime still updates the other phone when it is open */
      }
    },
  };
  return backend;
}
