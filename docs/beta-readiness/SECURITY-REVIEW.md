# VICE VERSA — security review package

Prepared 2026-12-17 on branch `beta-readiness` as a starting point for an independent review. It records what was tested, how to reproduce it, and what is known to be open. It is not a substitute for the review.

## System

| Part | What it is |
|---|---|
| Client | React + Vite PWA (`src/`), served by Vercel. Talks to Supabase directly with the public anon key and the user's JWT. |
| Data | Supabase Postgres (project in us-west-2). Every table in `public` has row-level security (RLS). Schema: `supabase/schema.sql`, migrations in `supabase/migrations/`. |
| Tenancy | A couple is a `crews` row with at most 2 `profiles`. Almost every policy scopes by `public.my_crew()`, a `security definer` function returning the caller's `profiles.crew_id`. Per-person data adds `user_id = auth.uid()` (or `owner`). |
| Files | Storage bucket `photos`: private, 10 MB, images only. Path `<crew_id>/<uid>/<uuid>.jpg`. Read: own crew folder. Write: own crew + own uid folder. Delete: owner. |
| Realtime | Postgres changes on 33 tables (RLS-filtered), plus a broadcast/presence topic `chat:<crew_id>` guarded by `realtime.messages` policies. |
| Server | Vercel functions in `api/`. |

The four server endpoints:

| Endpoint | Purpose | Authentication |
|---|---|---|
| `/api/v` | AI companion | User JWT. Data is read with the user's own JWT (RLS applies). Writes use service role after checks in `api/_lib/v/turn.ts`. |
| `/api/notify` | Push to partner | User JWT verified with `auth.getUser`. Sender and recipient must share `crew_id`. |
| `/api/activity` | Push for a feed line, called by the DB via pg_net | Shared secret header compared with `timingSafeEqual`. Recipient read from the row, never from the request. |
| `/api/cron` | Reminders and bills | `Authorization: Bearer CRON_SECRET`. |

**Secrets.** The service role key, VAPID private key, CRON_SECRET and ANTHROPIC_API_KEY exist only as Vercel server env vars. No `VITE_*` variable holds a secret.

## Trust boundaries worth attacking

1. Couple ↔ couple. A member of couple A reads or changes anything of couple B. This includes storage, realtime, RPC output, AI threads and push.
2. Partner ↔ partner. Some things are private inside a couple:
   - money with scope `me`, personal savings, goals and bills;
   - secret missions and surprise gifts (sealed tables readable only by the author);
   - personal V threads;
   - notification prefs;
   - the location sharing level.
3. Signed-out visitor (role `anon`) ↔ anything.
4. Leaving. After `delete_my_account`, what the remaining partner and the leaver can still reach.
5. Cost. The paid AI endpoint and its budget (`v_reserve` / `v_settle`, per-couple monthly cap).

## Automated evidence

**How to run:** `bash scripts/test-sql.sh` (needs local Postgres 16; it builds throwaway clusters).

**`supabase/test/test.sql`** is a functional and security suite of about 2,500 lines. It covers game rules, sealed tables, finance privacy, leaving, chat, the companion, etc.

**`supabase/test/isolation.sql`** walks the catalog rather than a hand-written list:
- It seeds a full couple (every feature, including V threads and usage). It then lets three attackers loose:
  - a member of another couple;
  - a signed-in user with no couple;
  - `anon`.
- For each table in `public`, `storage`, `realtime` and `auth`, each attacker tries:
  - **read:** no visible row may mention a foreign crew, user or thread id;
  - **change:** `update col = col` and `delete` on everything; a before/after md5 of all foreign rows must match;
  - **plant:** insert a copy of a foreign row; it must be refused;
  - **point:** insert an own row that references foreign objects; it must be refused;
  - **RPC:** every callable function with foreign ids; outputs are checked for foreign ids;
  - **realtime:** read and insert on `chat:<foreign crew>`.
- Result on 2026-12-17: 48 tables covered (all except `storage.buckets`), 0 LEAK, 0 WRITE, 0 CHANGED.
- Mutation check: six deliberately broken policies were all detected (`memories` select, `events` insert, `v_messages` select, `storage.objects` select, `tasks` delete, `money_entries` update+select).

**Live-vs-repo parity.** On 2026-12-17 the live database's policies (112), function bodies (103) and storage/realtime policies (5) were compared read-only against a fresh load of `schema.sql`. They are identical.

**Secret scan.** No key material was found in tracked files, in full git history, or in the production build output.

## Known open items

| ID | Severity | Item |
|---|---|---|
| B1 | High | Sign-up is open to anyone. Combined with per-account AI budgets this is a cost-abuse path, and with B3 an impersonation path. Planned: invite-code gate in a `before_user_created` auth hook, plus a cap on new couples. |
| B3 | High | Email confirmation is off (`mailer_autoconfirm`); no SMTP is configured. A user can register with someone else's address. |
| B2 | High (availability) | No password recovery flow. |
| B4 | High (cost) | The AI budget is per couple ($5/mo default) with no global monthly ceiling. |
| B5 | High (privacy) | After a partner leaves with "keep for partner", the crew keeps the shared history. A new partner who joins later can read the previous couple's chat (sender removed), memories, photos and shared money. Planned: a crew that had a departure stops accepting joins; re-pairing creates a new crew. |
| I6 | Medium | Vercel preview deployments use the production database and the service role key. |
| I7 | Low | `/api/notify` accepts `url` values like `//host` (protocol-relative). The service worker opens them, so a partner could send a push that opens an external site. Fix: require `^/(?![/\\])`. |
| L1 | Low | Role `anon` holds `TRUNCATE`, `TRIGGER`, `REFERENCES` on about 30 public tables. These can't be used through PostgREST; revoke anyway. |
| L2 | Low | `v_shared_on(uuid)` answers for any crew id (needs the uuid). Restrict to `my_crew()`. |
| L3 | Low | `SUPABASE_SERVICE_ROLE_KEY` is stored as an "encrypted" (team-readable) Vercel var and exists in the development target. |
| L4 | Low | Minimum password length is 6; no leaked-password check. |

## Not tested here, suggested for the review

- **Auth service configuration.** JWT expiry is 3600 s and refresh rotation is on. Review rate limits and session revocation on account deletion: the access token stays valid until it expires, while RLS falls back to `my_crew() = null`.
- **Push.** Behaviour of web push endpoint reuse (`push_subscriptions.endpoint` is unique) when one device switches accounts.
- **AI endpoint.** Prompt-injection resistance of V. The model only sees the caller's own couple through RLS-scoped reads, and it proposes cards the user must confirm, so injection can't reach other tenants by design. Behaviour is still worth probing.
- **Client hardening.** CSP and security headers on the Vercel deployment.
- **Denial of service.** Rate limits per user exist for V (per minute and per day) and for join codes (10 wrong tries an hour). They don't exist for ordinary table writes.
