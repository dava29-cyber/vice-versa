# VICE VERSA playtest

## Arcade

Open the playtest with `/?demo&arcade` and choose Play with V on Sea Battle, 8-Ball or Skyline. Skyline practice still records a solo best. Each match against V is saved locally by game and player. V uses the game rules on the device. No model key is needed. Demo players can share a browser through separate tabs. Separate phones need the shared backend.

## Isolation and staging

The Git deployment setting in `vercel.json` excludes the beta-readiness branch from automatic Vercel builds while its preview environment shares production credentials. Keep the private Sites build in demo mode until staging has been verified. Publish only the contents of the static build and hosting manifest. No production environment files, service keys or production data belong in staging.

For an empty test project, the baseline is `supabase/schema.sql`. The isolated playtest should have both `v_cap_all_micro` and `v_cap_couple_micro` set to zero, invitations enabled and no external AI keys. Leave VITE_V_ENABLED unset. Supply only the test project URL and publishable key to the browser build. Use a beta code longer than eight characters so it cannot be mistaken for a partner code. Keep email confirmation enabled. Verify the test origin and /?reset=1 redirect allowlist, delivery to authorized test inboxes and expiry before inviting testers. A static deployment alone does not host the push or cron endpoints.

## Migration behavior

The incremental update after the Sea Battle change is `supabase/migrations/2026-12-23-beta-guards.sql`. Keep access closed through the entire upgrade. On its first run, the guard prevents new partners from joining pre-existing cities with fewer than two members, including genuine first-time invitations. The previous schema cannot reliably distinguish these cases. This keeps existing records intact. Do not recommend deleting a city as a way to reopen an invitation. For a newly created city, applying the guard again preserves its pending invitation. Both sign-up and acceptance check eligibility.

## Verification

- Run `npm test`, `npm run build` and `npm run test:sql`. The SQL runner uses a disposable local Postgres cluster and the pre-beta schema from commit e391cbb. Use a checkout containing that commit. The tests include two connections competing for the last place with different codes.
- Run `MIGRATIONS=1 bash scripts/test-sql-upgrade.sh` for the incremental migration path.
- The regression runner includes `check-vgame.cjs` and `check-beta.cjs`. The latter intercepts dummy Supabase requests for sign-up, recovery and password change. It does not send email.
- Before enabling shared play, use two separate browser profiles with synthetic accounts. Verify creation, partner link, turn changes, chat delivery, shared and personal finances, and leaving. Verify that a third account cannot join the former city. Check actual push delivery separately from in-app activity.
