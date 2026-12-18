#!/bin/bash
# Full regression before a release (preview or prod). One log per step, a summary at the end.
#
# Needs, already running from this checkout:
#   - `npm run build && npx vite preview --port $PREVIEW_PORT`  (default 4173; the build step below rebuilds dist)
#   - `npx vite --port $DEV_PORT`                               (default 5173; demo mode, no .env.local)
# check-offline-boot needs a dev server that *thinks* it has a backend: the script starts one itself on
# $OFFLINE_PORT (default 5174) with a dummy Supabase URL and key (every supabase.co request is blocked in the
# check anyway), and stops it afterwards. No secrets are used.
#
# Usage: bash scripts/regress.sh            → logs and summary.txt in $REG_DIR (default /tmp/vv-regress)
# Takes ~90 minutes (check-i18n ~7–9, check-design screens ~25, sheets ~40). Read summary.txt: every line should say exit=0.
cd "$(dirname "$0")/.."
R=${REG_DIR:-/tmp/vv-regress}; mkdir -p "$R"
PP=${PREVIEW_PORT:-4173}; DP=${DEV_PORT:-5173}; OP=${OFFLINE_PORT:-5174}
rm -f "$R"/*.log "$R"/summary.txt
run() { local name=$1; shift; local t0=$(date +%s); timeout 3600 "$@" > "$R/$name.log" 2>&1; local e=$?; echo "$name exit=$e ($(( $(date +%s) - t0 ))s) :: $(grep -v '^\s*$' "$R/$name.log" | tail -1 | cut -c1-120)" >> "$R/summary.txt"; }
P="http://localhost:$PP/?demo"; P0="http://localhost:$PP/"; D="http://localhost:$DP/?demo"; D0="http://localhost:$DP/"
run tsc npx tsc -b
run vitest npx vitest run
run api bash -c 'cd api && npx tsc -p . && npx vitest run'
run build npm run build
run sql bash scripts/test-sql.sh
run sql-upgrade bash scripts/test-sql-upgrade.sh
run v-docs npx tsx scripts/v-library-doc.mjs --check
for c in check-activity check-arcade check-vgame check-calendar check-chat check-decide check-finance check-future check-hub check-jobs check-map check-memories check-privacy check-safehouse check-settings check-theme check-today check-together check-v11 check-v; do
  run $c env BASE_URL=$P node scripts/$c.cjs
done
for c in check-composer check-crash check-sheets e2e-features e2e-demo; do run $c env BASE_URL=$P0 node scripts/$c.cjs; done
run check-planner env BASE_URL=$D node scripts/check-planner.cjs
run check-intro-map env BASE_URL=$D0 node scripts/check-intro-map.cjs
VITE_SUPABASE_URL=https://offline-test.supabase.co VITE_SUPABASE_ANON_KEY=dummy npx vite --port $OP --strictPort --bypass-lock > "$R/offline-dev.log" 2>&1 &
OPID=$!; sleep 7
run check-beta env BASE_URL="http://localhost:$OP/" DEMO_URL=$P node scripts/check-beta.cjs
run check-offline-boot env BASE_URL="http://localhost:$OP/" node scripts/check-offline-boot.cjs
kill $OPID 2>/dev/null; pkill -f "vite --port $OP" 2>/dev/null
run check-i18n env BASE_URL=$P node scripts/check-i18n.cjs
run check-design env BASE_URL=$P SCREENS=phone,settings,map,chat,jobs,bank,bank-month,bank-bills,bank-goals,progress,v,v-home LANGS=en,uk,ru THEMES=dark,light WIDTHS=320,375,390 node scripts/check-design.cjs
run check-design-sheets env BASE_URL=$P SHEETS=1 LANGS=en,uk,ru THEMES=dark,light WIDTHS=320,375,390 node scripts/check-design.cjs
run check-update env BASE_URL=$P0 node scripts/check-update.cjs
echo DONE >> "$R/summary.txt"
