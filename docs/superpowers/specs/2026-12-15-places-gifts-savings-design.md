# Places, achievement gifts and savings: design

Approved by David on 2026-12-15 (chat). Small-to-medium change to the live VICE VERSA app.

## Intent

Make the game more personal: your own places on the map, real gifts from your partner for achievements, and your real savings visible next to the daily money tracking.

## 1. My places

- Phone tab → **My places**: list of your places, **+** adds one. Add = search an address (Photon, biased to New York, like missions) or drop a pin on the map (the existing "pick on map" flow), then a name and a kind: home, work, gym, hobby, food, other (each with an icon).
- You can rename or delete your own places. Both partners' places are visible to both (crew-visible, like everything else).
- Map: places show as small round icons in the owner's colour, below mission blips; tapping shows name, owner, and "Plan a mission here".
- Mission planner: when picking a location, a row **Your places** (both partners' places) sets the mission location in one tap.

## 2. Gifts for achievements (option A: partner sets them in advance)

- Stats tab → partner's achievements list (a toggle "Mine / <partner>"). Each not-yet-unlocked achievement of the partner has **Set a gift**: text (e.g. "Dinner anywhere you like") and a **Surprise** switch.
- The recipient sees on their own achievements: the gift text, or "🎁 Gift waiting" if it is a surprise.
- One gift per achievement per recipient; the giver can change or remove it until it is unlocked.
- When the achievement unlocks (derived, as today), the recipient gets a **GIFT UNLOCKED** overlay and the gift appears in Phone → Vouchers, next to shop vouchers; cash-in works the same way (giver is notified, marks it delivered by the same flow as shop vouchers).
- Unlock detection follows the existing "seen" mechanism, so a first load raises no overlays.

## 3. Savings

- Bank tab → **Savings** card at the top of the month section: total across accounts, change since the previous update, a small line chart of the total over time, and a goal bar if a savings goal is set.
- Accounts: **Joint**, **David**, **Aislinn** (owner = null for joint, or a player). **Update balance**: pick account, enter the current balance, date defaults to today, optional note. Each update is a snapshot; the current total = latest snapshot of each account.
- Savings goal: amount and optional label (e.g. "$20,000 · Japan trip"), set on the crew, next to the existing monthly goal.
- History list of updates; you can delete your own updates.
- The monthly recap shows the savings total and change over the month when there are snapshots.

## Approaches considered

- Places: crew-shared table vs per-device storage. Shared table chosen: both phones see both partners' places and they survive reinstalls.
- Gifts: (A) partner sets in advance, (B) recipient picks from a list when unlocking. David chose A for the surprise.
- Savings: (1) snapshots of balances per account, (2) one starting balance plus derived "made − spent". Snapshots chosen: logged made − spent is not the same as money moved into savings; real balances are what they want to see.

## Constraints

- Supabase schema stays re-runnable; new tables get RLS scoped to the crew, explicit grants, realtime.
- Demo mode supports all three with seeded examples.
- Existing data is untouched.

## Left to the builder

Exact visuals in the existing soft style; icons from the existing set; chart in the same style as the daily chart.
