# Final polish & hardening — working plan (autonomous run)

Source: owner's "Final Product Polish & QA" brief (2026-12-15). Owner said: skip anything uncertain; no paid services, no subscriptions.
Branch: final-polish. Ledger: .superpowers/sdd/final-polish/progress.md

## Tasks
1. Backup live DB (JSON of every public table) to .secrets/ before any migration.
2. Security (server-enforced):
   - mission guard triggers: server sets rewards from difficulty, timestamps, legal status transitions by role; content immutable; delete only by creator and never a completed mission.
   - secret missions sealed in mission_secrets (creator-only until revealed); reveal_mission RPC checks time / accept / distance.
   - gifts via RPCs set_gift/delete_gift/unlock_gift/redeem_gift; surprise text sealed in gift_secrets; unlock verified by SQL achievement check.
   - purchases via buy_item (server cash balance, advisory lock) / redeem_purchase; daily via complete_daily (ported challenge picker, fixed xp/cash).
   - per-author ownership on money_entries, places, savings_snapshots, shop_items; savings owner must be crew member.
   - storage path must be <crew>/<uid>/...; crews: invite_code immutable.
   - SQL tests: each attack refused; legit flows pass.
3. Sync: DELETE events (unfiltered, id-matched) → refresh; reconnect refresh.
4. Savings: first balance of an account = baseline, not growth; changes per account; recap shows last-known savings + "as of" date, growth only from confirmed updates.
5. Intro: add steam train; full intro first launch, short (~1.2s union) later launches; heart on login screen.
6. iPhone/UX polish: 16px inputs, safe areas, overflow-x, offline banner, friendly errors, confirmations, empty states.
7. Game mechanics edge cases (timezones/day change/relocks) + tests.
8. Perf: bundle, console errors.
9. Independent reviews (security / QA / UX / perf), one fix pass.
10. Live migration (after backup), deploy, live two-player + attack test with throwaway accounts, cleanup, report.
