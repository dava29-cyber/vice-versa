// Future Together end to end, in the demo, with both partners on their own phone (two pages that sync):
// a goal with a new shared savings goal, a step for the partner ticked off on the other phone, money put aside
// moving the progress, a step that becomes a mission, marking it achieved, and deleting it without losing steps or money.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const errs = [];
  const david = await ctx.newPage();
  david.on('pageerror', (e) => errs.push(e.message));
  await david.goto(BASE);
  await david.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); });
  const aislinn = await ctx.newPage();
  aislinn.on('pageerror', (e) => errs.push(e.message));
  await aislinn.addInitScript(() => sessionStorage.setItem('vv-demo-player', 'demo-aislinn'));
  const skipRecap = async (p) => { const r = p.locator('.recap .btn.primary'); if (await r.isVisible({ timeout: 2500 }).catch(() => false)) await r.click(); };
  const open = async (p) => { await p.goto(`${BASE}&tab=progress&future&lang=en`); await skipRecap(p); await p.waitForSelector('.future', { timeout: 20000 }); };
  const db = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('vv-demo-db-v3')));
  const card = (p, title) => p.locator('.future-card', { hasText: title }).first();
  const pct = async (p, title) => Number((await card(p, title).locator('.future-pct').innerText()).replace('%', ''));
  const today = await david.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const plus = (n) => { const [y, m, d] = today.split('-').map(Number); const x = new Date(y, m - 1, d + n, 12); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

  await open(david);
  await open(aislinn);
  const w0 = await db(david);
  ok(w0.futures.length === 2 && w0.tasks.filter((t) => t.goal_id).length === 8, 'the demo couple has two goals with their steps');
  ok(await pct(david, 'Our own place') === 25, 'a goal without money is as far along as its steps (1 of 4)');
  ok(await pct(david, 'Two weeks in Japan') === 75, 'one with money averages steps (2 of 4) and money (reached)');

  // ── Aislinn adds a goal with a new shared savings goal; David's phone shows it ──
  await aislinn.click('.future .btn.ghost:has-text("New goal")');
  await aislinn.fill('.future-edit input[data-autofocus]', 'Get a dog');
  await aislinn.click('.future-edit .icon-pick[aria-label="Pet"]');
  await aislinn.fill('.future-edit input[type="date"]', plus(200));
  await aislinn.click('.future-edit .level-card:has-text("Start a shared savings goal")');
  await aislinn.fill('.future-edit input[inputmode="decimal"]', '3000');
  await aislinn.click('.future-edit .btn.block.primary');
  await aislinn.waitForTimeout(600);
  let w = await db(aislinn);
  const dog = w.futures.find((f) => f.title === 'Get a dog');
  const fund = dog && w.goals.find((g) => g.id === dog.savings_goal_id);
  ok(!!dog && dog.icon === 'paw' && dog.target_day === plus(200) && dog.created_by === 'demo-aislinn', 'the goal is saved with its icon and date');
  ok(!!fund && fund.owner === null && fund.target === 3000 && fund.tracks === 'set_aside', '…and a shared savings goal of $3,000 backs it');
  ok(await aislinn.locator('.future-sheet').count() === 0 && await card(aislinn, 'Get a dog').isVisible(), 'the new goal is on her list');
  await david.bringToFront();
  await david.waitForTimeout(800);
  ok(await card(david, 'Get a dog').isVisible(), 'David sees it on his phone');
  ok(await pct(david, 'Get a dog') === 0, 'nothing done yet: 0%');

  // ── David adds a step for Aislinn from the goal; she ticks it off inside the goal ──
  await card(david, 'Get a dog').click();
  await david.waitForSelector('.future-sheet');
  await david.click('.future-sheet .btn.ghost:has-text("Add a step")');
  await david.waitForSelector('.task-sheet');
  ok(await david.inputValue('.task-sheet select') === dog.id, 'a step added from the goal belongs to it');
  await david.fill('.task-sheet input[data-autofocus]', 'Find a vet nearby');
  await david.click('.task-sheet .seg-btn:has-text("Aislinn")');
  await david.click('.task-sheet .btn.block');
  await david.waitForSelector('.future-sheet');
  ok(await david.locator('.future-sheet .todo-row', { hasText: 'Find a vet nearby' }).count() === 1, 'after saving, the goal opens again with the step on it');
  w = await db(david);
  const vet = w.tasks.find((t) => t.title === 'Find a vet nearby');
  ok(vet && vet.goal_id === dog.id && vet.assignee === 'demo-aislinn' && !vet.list_id, 'the step is a to-do for Aislinn, tied to the goal');
  await david.keyboard.press('Escape');

  await aislinn.bringToFront();
  await aislinn.waitForTimeout(800);
  await card(aislinn, 'Get a dog').click();
  await aislinn.waitForSelector('.future-sheet');
  const step = aislinn.locator('.future-sheet .todo-row', { hasText: 'Find a vet nearby' });
  ok(await step.locator('.who-tag').innerText() === 'Me', 'on her phone the step is hers');
  await step.locator('.todo-check').click();
  await aislinn.waitForTimeout(500);
  ok((await db(aislinn)).tasks.find((t) => t.title === 'Find a vet nearby').done_by === 'demo-aislinn', 'she ticks it off in the goal');
  await aislinn.keyboard.press('Escape');
  await aislinn.waitForTimeout(300);
  ok(await pct(aislinn, 'Get a dog') === 50, 'steps done (1 of 1), no money yet: 50%');

  // the step is in the plan too, and says which goal it belongs to
  await aislinn.goto(`${BASE}&tab=jobs&plan&lang=en`);
  await skipRecap(aislinn);
  await aislinn.waitForSelector('.plan');
  await aislinn.click('.plan .done-goals summary');
  ok((await aislinn.locator('.todo-row', { hasText: 'Find a vet nearby' }).innerText()).includes('For: Get a dog'), 'in the plan the to-do says it is for the goal');

  // ── David puts money aside from the goal's Bank link; progress follows ──
  await david.bringToFront();
  await card(david, 'Get a dog').click();
  await david.click('.future-money .link-btn');
  await david.waitForSelector('.bank-tabs');
  ok(await david.locator('.bank-tabs .seg-btn.on').innerText().then((s) => /goals/i.test(s)), '“Open in the Bank” lands on the Goals tab');
  await david.locator('.goal-card', { hasText: 'Get a dog' }).locator('.goal-actions .btn.saved').click();
  await david.fill('.amount-input', '1500');
  await david.click('.sheet .btn.block.primary');
  await david.waitForTimeout(600);
  await open(david);
  ok(await pct(david, 'Get a dog') === 75, 'half the money put aside: (100% + 50%) / 2 = 75%');
  ok(/\$1,500 of \$3,000/i.test(await card(david, 'Get a dog').innerText()), 'the card shows the money');

  // ── a step becomes a mission and is listed under the goal ──
  await card(david, 'Two weeks in Japan').click();
  await david.locator('.future-sheet .todo-row', { hasText: 'Book the flights' }).locator('.todo-body').click();
  await david.click('.task-sheet .make-mission');
  await david.waitForSelector('.composer');
  await david.click('.btn.primary.block >> text=Send mission');
  await david.waitForTimeout(800);
  await open(david);
  await card(david, 'Two weeks in Japan').click();
  ok(await david.locator('.future-mission', { hasText: 'Book the flights' }).count() === 1, 'the mission it became is listed under the goal');
  await david.keyboard.press('Escape');

  // ── Aislinn marks the dog goal achieved; David sees it under Achieved ──
  await aislinn.bringToFront();
  await open(aislinn);
  await card(aislinn, 'Get a dog').click();
  await aislinn.click('.future-sheet .btn.primary:has-text("We did it")');
  await aislinn.waitForTimeout(500);
  ok(!!(await db(aislinn)).futures.find((f) => f.title === 'Get a dog').done_at, 'she marks it achieved');
  await aislinn.keyboard.press('Escape');
  await david.bringToFront();
  await david.waitForTimeout(800);
  await david.click('.future .done-goals summary');
  ok(await pct(david, 'Get a dog') === 100 && (await card(david, 'Get a dog').getAttribute('class')).includes('achieved'), 'David sees it achieved, 100%');

  // ── deleting the goal keeps its step as a to-do and its savings goal in the Bank ──
  await card(david, 'Get a dog').click();
  await david.click('.future-sheet .icon-btn[aria-label="Edit goal"]');
  await david.click('.future-edit .btn.bad');
  await david.click('.confirm .btn.bad, .ov .btn.bad, [role="dialog"] .btn.bad >> nth=-1');
  await david.waitForTimeout(600);
  w = await db(david);
  ok(!w.futures.some((f) => f.title === 'Get a dog'), 'the goal is gone');
  ok(w.tasks.find((t) => t.title === 'Find a vet nearby')?.goal_id === null, 'its step stays, as a plain to-do');
  ok(w.goals.some((g) => g.id === fund.id) && w.goalMoves.some((m) => m.goal_id === fund.id && m.amount === 1500), 'its savings goal and the money put aside stay');

  ok(errs.length === 0, `no page errors ${errs.join(' | ')}`);
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL OK');
  process.exit(failed ? 1 : 0);
})();
