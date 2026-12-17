// Finance 2.0 end to end, in the demo, with both partners on their own phone (two pages that sync):
// a shared budget, a bill paid and one skipped, an income received, an own category, a goal with money put aside.
// Checks that settling logs a real entry, that real money and projections stay apart, and what each partner may change.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const david = await ctx.newPage();
  const errs = [];
  for (const p of [david]) p.on('pageerror', (e) => errs.push(e.message));
  await david.goto(BASE);
  await david.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); });
  const aislinn = await ctx.newPage();
  aislinn.on('pageerror', (e) => errs.push(e.message));
  await aislinn.addInitScript(() => sessionStorage.setItem('vv-demo-player', 'demo-aislinn'));
  const skipRecap = async (p) => { const r = p.locator('.recap .btn.primary'); if (await r.isVisible({ timeout: 2500 }).catch(() => false)) await r.click(); };
  const open = async (p, tab) => { await p.goto(`${BASE}&tab=bank&bank=${tab}&lang=en`); await skipRecap(p); await p.waitForSelector('.bank-tabs', { timeout: 20000 }); };
  const db = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('vv-demo-db-v3')));
  const toast = (p) => p.locator('.toast').last().innerText({ timeout: 4000 }).catch(() => '');

  await open(david, 'bills');
  await open(aislinn, 'bills');
  const before = await db(david);
  const moneyBefore = before.money.length;
  const savingsBefore = JSON.stringify(before.savings);
  ok(before.recurring.length > 0 && before.goals.length > 0 && before.budgets.length > 0, 'the demo couple has bills, goals and budgets');

  // ── the redesign: real money never shows a coin, the everyday buttons are big, bills are short rows ──
  for (const tab of ['day', 'month', 'bills', 'goals']) {
    await open(david, tab);
    ok(await david.locator('.screen .game-cash').count() === 0, `real money only in Bank › ${tab}: no game-cash coin`);
  }
  await open(david, 'day');
  const hs = await david.locator('.bank-day .btn.made, .bank-day .btn.spent').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  ok(hs.length === 2 && hs.every((h) => h >= 48), `«I made» and «I spent» are at least 48 px high (${hs.map(Math.round)})`);
  ok(await david.locator('.group .entry-row').count() >= 1, 'the day’s entries are one grouped list');
  await open(david, 'bills');
  const dueHs = await david.locator('.due-row').evaluateAll((els) => els.map((e) => e.getBoundingClientRect().height));
  ok(dueHs.length > 0 && Math.max(...dueHs) <= 72, `each bill due is one short row (tallest ${Math.round(Math.max(...dueHs))} px)`);
  ok(await david.locator('.repeat-row').count() === 0, 'the repeating list is folded away at first');
  await david.click('.repeat-toggle');
  ok(await david.locator('.repeat-row').count() > 0, '…and opens in place');

  // ── a new shared bill, added by David, shows up on Aislinn's phone ──
  await david.click('button.btn.spent:has-text("Bill")');
  await david.fill('.recurring-sheet input[placeholder^="Rent"]', 'Gym membership');
  await david.fill('.recurring-sheet .amount-input', '60');
  const due = await david.evaluate(() => { const d = new Date(); d.setDate(d.getDate() + 2); return d.toISOString().slice(0, 10); });
  await david.locator('.recurring-sheet input[type="date"]').first().fill(due);
  await david.click('.recurring-sheet .btn.block');
  await david.waitForTimeout(400);
  ok((await db(david)).recurring.some((r) => r.name === 'Gym membership' && r.owner === null && r.amount === 60), 'David adds a shared bill');
  await aislinn.waitForTimeout(600);
  ok(await aislinn.locator('.due-row:has-text("Gym membership")').count() === 1, '…and it appears on Aislinn’s phone');

  // ── Aislinn pays it (a bit more than usual): a real shared entry, linked to that due date ──
  const row = aislinn.locator('.due-row:has-text("Gym membership")');
  await row.click();
  await aislinn.fill('.settle-sheet .amount-input', '64.5');
  await aislinn.click('.settle-sheet .btn.block');
  await aislinn.waitForTimeout(400);
  let w = await db(aislinn);
  const gym = w.recurring.find((r) => r.name === 'Gym membership');
  const paid = w.money.filter((e) => e.recurring_id === gym.id);
  ok(paid.length === 1 && paid[0].amount === 64.5 && paid[0].scope === 'shared' && paid[0].user_id === 'demo-aislinn' && paid[0].due_day === due, 'paying logs the real amount as a shared entry of Aislinn’s, for that due date');
  ok(gym.paid_through === due && gym.amount === 60, 'the bill moves on; its usual amount stays an estimate');
  await david.waitForTimeout(600);
  ok(await david.locator('.due-row:has-text("Gym membership")').count() === 0, 'David no longer sees it due (synced)');

  // ── the partner's own bill has no buttons; David skips his own streaming once ──
  ok(await david.locator('.due-row:has-text("Phone plan")').evaluateAll((els) => els.every((e) => e.tagName !== 'BUTTON' && !e.querySelector('button'))), 'David cannot settle Aislinn’s own phone plan');
  const stream = david.locator('.due-row:has-text("Streaming")').first();
  await stream.click();
  await david.click('.settle-sheet button:has-text("Skip")');
  await david.locator('.confirm .btn:has-text("Skip")').click();
  await david.waitForTimeout(400);
  w = await db(david);
  const st = w.recurring.find((r) => r.name === 'Streaming');
  ok(st.paid_through && !w.money.some((e) => e.recurring_id === st.id), 'skipping moves the bill on and logs nothing');

  // ── a shared budget with its own category ──
  await open(david, 'month');
  await david.click('button:has-text("Your categories")');
  await david.click('.categories-sheet button:has-text("New category")');
  await david.fill('.sheet-body input[maxlength="30"]', 'Plants');
  await david.click('.sheet-body .btn.block.primary');
  await david.waitForTimeout(300);
  w = await db(david);
  const plants = w.categories.find((c) => c.label === 'Plants');
  ok(!!plants, 'an own category');
  await david.keyboard.press('Escape');
  await david.waitForTimeout(300);
  await david.click('button:has-text("Add budget")');
  await david.click(`.budget-sheet .chip:has-text("Plants")`);
  await david.fill('.budget-sheet .amount-input', '50');
  await david.click('.budget-sheet .btn.block.primary');
  await david.waitForTimeout(300);
  w = await db(david);
  ok(w.budgets.some((x) => x.category === plants.id && x.owner === null && x.amount === 50), 'a shared budget for it');
  ok(await david.locator('.budget-row:has-text("Plants")').count() === 1, 'shown in the month');

  // spend on it as shared money, then see the budget count it
  await open(david, 'day');
  await david.click('button.btn.spent:has-text("I spent")');
  await david.fill('.amount-input', '20');
  await david.click('.seg-btn:has-text("Shared")');
  await david.click('.chip:has-text("Plants")');
  await david.click('.sheet-body .btn.block');
  await david.waitForTimeout(300);
  await open(david, 'month');
  const plantsRow = await david.locator('.budget-row:has-text("Plants")').innerText();
  ok(plantsRow.toLowerCase().includes('$20 of $50'), 'the budget counts the shared spending ' + JSON.stringify(plantsRow));
  await david.click('.view-chips .chip:has-text("Mine")');
  ok(await david.locator('.budget-row:has-text("Plants")').count() === 0, 'and only in the views it belongs to');
  const proj = await david.locator('.projection').count();
  ok(proj <= 1, 'the projection is one separate block');

  // ── a goal: put money aside together ──
  await open(david, 'goals');
  await david.click('button:has-text("New goal")');
  await david.fill('.goal-sheet input[maxlength="60"]', 'Weekend in Montauk');
  await david.fill('.goal-sheet input[inputmode="decimal"]', '900');
  await david.click('.goal-sheet .btn.block.primary');
  await david.waitForTimeout(300);
  const card = david.locator('.goal-card:has-text("Weekend in Montauk")');
  await card.locator('button:has-text("Put aside")').click();
  await david.fill('.move-sheet .amount-input', '150');
  await david.click('.move-sheet .btn.block');
  await david.waitForTimeout(300);
  await open(aislinn, 'goals');
  const ac = aislinn.locator('.goal-card:has-text("Weekend in Montauk")');
  ok((await ac.innerText()).includes('$150'), 'Aislinn sees the shared goal with what David put aside');
  await ac.locator('button:has-text("Put aside")').click();
  await aislinn.fill('.move-sheet .amount-input', '100');
  await aislinn.click('.move-sheet .btn.block');
  await aislinn.waitForTimeout(300);
  ok((await ac.innerText()).includes('$250'), 'and adds her part');
  ok((await ac.innerText()).toLowerCase().includes('not enough history'), 'a new goal makes no promise about its pace');
  ok(await aislinn.locator('.goal-card:has-text("Weekend in Montauk") .goal-head').isEnabled(), 'either partner can edit a shared goal');
  ok(!(await david.locator('.goal-card:has-text("New camera") .goal-head').isEnabled()), 'but not the other’s own goal');

  // ── nothing real changed by itself ──
  w = await db(david);
  ok(JSON.stringify(w.savings) === savingsBefore, 'savings balances untouched by goals and bills');
  ok(w.money.length === moneyBefore + 2, 'exactly two new entries: the paid bill and the plants');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL OK');
  process.exit(failed ? 1 : 0);
})();
