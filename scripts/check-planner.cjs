// Shared Life Planner end to end, in the demo, with both partners on their own phone (two pages that sync):
// a to-do for the partner, ticked off on the other phone; a weekly chore that moves on; a shopping list both
// fill and clear; a to-do that becomes a mission (one row, shown once in the calendar); the week opening a day.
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
  const open = async (p) => { await p.goto(`${BASE}&tab=jobs&plan&lang=en`); await skipRecap(p); await p.waitForSelector('.plan', { timeout: 20000 }); };
  const db = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('vv-demo-db-v3')));
  const row = (p, title) => p.locator('.todo-row', { hasText: title }).first();
  const today = await david.evaluate(() => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; });
  const plus = (n) => { const [y, m, d] = today.split('-').map(Number); const x = new Date(y, m - 1, d + n, 12); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}`; };

  await open(david);
  await open(aislinn);
  const before = await db(david);
  ok(before.tasks.length > 0 && before.lists.length === 2, 'the demo couple has to-dos, chores and two lists');
  ok(await david.locator('.week-day').count() === 7, 'the week shows seven days');
  ok(await david.locator('.week-day.today .week-chip', { hasText: 'Take out the recycling' }).count() === 1, 'today’s chore is in today’s row');

  // ── David adds a to-do for Aislinn; she sees it as hers and ticks it off; he sees who did it ──
  await david.click('.plan .btn.primary:has-text("New to-do")');
  await david.fill('.task-sheet input[placeholder^="e.g."]', 'Fix the shelf');
  await david.click('.task-sheet .seg-btn:has-text("Aislinn")');
  await david.fill('.task-sheet input[type="date"]', plus(1));
  await david.click('.task-sheet .btn.block');
  await david.waitForTimeout(500);
  const added = (await db(david)).tasks.find((t) => t.title === 'Fix the shelf');
  ok(added && added.assignee === 'demo-aislinn' && added.due_day === plus(1) && added.created_by === 'demo-david', 'saved for Aislinn, tomorrow');
  await aislinn.bringToFront();
  await aislinn.waitForTimeout(800);
  ok(await row(aislinn, 'Fix the shelf').locator('.who-tag').innerText().catch(() => '') === 'Me', '…on her phone it is hers');
  await row(aislinn, 'Fix the shelf').locator('.todo-check').click();
  await aislinn.waitForTimeout(500);
  const ticked = (await db(aislinn)).tasks.find((t) => t.title === 'Fix the shelf');
  ok(ticked.done_by === 'demo-aislinn' && !!ticked.done_at, 'she ticks it off; the app notes it was her');
  await david.bringToFront();
  await david.waitForTimeout(800);
  await david.click('.plan .done-goals summary');
  ok((await row(david, 'Fix the shelf').innerText()).includes('Done by Aislinn'), 'David sees it done, by Aislinn');

  // ── a weekly chore moves on a week when ticked, and shows who did it last ──
  await row(david, 'Take out the recycling').locator('.todo-check').click();
  await david.waitForTimeout(500);
  const chore = (await db(david)).tasks.find((t) => t.title === 'Take out the recycling');
  ok(chore.due_day === plus(7) && chore.last_done_by === 'demo-david' && !chore.done_at, 'the chore moves to next week, never “done” for good');
  ok((await row(david, 'Take out the recycling').innerText()).includes('Last done by Me'), 'and says who did it last');
  const twice = await david.evaluate(async ([d]) => {
    const { backend } = await import('/src/backend/index.ts');
    const t = JSON.parse(localStorage.getItem('vv-demo-db-v3')).tasks.find((x) => x.title === 'Take out the recycling');
    try { await backend.completeTask(t.id, d, d); return 'moved'; } catch (e) { return e.message; }
  }, [today]);
  ok(twice === 'Already ticked off on the other phone', 'the other phone cannot tick the same date again');

  // ── a shopping list both partners fill, tick and clear ──
  await aislinn.bringToFront();
  await aislinn.click('.list-card:has-text("Groceries")');
  await aislinn.fill('.list-sheet input', 'Bananas');
  await aislinn.press('.list-sheet input', 'Enter');
  await aislinn.waitForTimeout(400);
  ok(await aislinn.locator('.list-sheet .list-item', { hasText: 'Bananas' }).count() === 1, 'Aislinn adds bananas');
  await david.bringToFront();
  await david.waitForTimeout(800);
  await david.click('.list-card:has-text("Groceries")');
  ok(await david.locator('.list-sheet .list-item', { hasText: 'Bananas' }).count() === 1, '…and they are on David’s list');
  await david.click('.list-sheet .list-item:has-text("Bananas")');
  await david.waitForTimeout(400);
  ok(await david.locator('.list-sheet .list-item.got', { hasText: 'Bananas' }).count() === 1, 'David ticks them');
  await david.click('.list-sheet .btn:has-text("Clear 2 ticked")');
  await david.waitForTimeout(400);
  const list = (await db(david)).tasks.filter((t) => t.list_id === before.lists.find((l) => l.title === 'Groceries').id);
  ok(!list.some((t) => t.title === 'Bananas' || t.title === 'Coffee beans') && list.length === 4, 'clearing removes only the ticked ones');
  await david.keyboard.press('Escape');
  await david.waitForTimeout(300);

  // ── a to-do becomes a mission: still one row, the calendar shows the mission only ──
  await row(david, 'Plan Mom’s birthday dinner').locator('.todo-body').click();
  await david.click('.task-sheet .make-mission');
  await david.waitForSelector('.composer');
  ok(await david.inputValue('input[placeholder="e.g. Operation Breakfast"]') === 'Plan Mom’s birthday dinner', 'the composer starts from the to-do');
  await david.click('.btn.primary.block >> text=Send mission');
  await david.waitForTimeout(800);
  const w = await db(david);
  const linked = w.tasks.find((t) => t.title === 'Plan Mom’s birthday dinner');
  const mission = w.missions.find((m) => m.id === linked.mission_id);
  ok(!!mission && w.tasks.filter((t) => t.title === 'Plan Mom’s birthday dinner').length === 1, 'the to-do points at the new mission, no copy');
  await david.goto(`${BASE}&tab=jobs&plan&lang=en`);
  await skipRecap(david);
  await david.waitForSelector('.plan');
  ok((await row(david, 'Plan Mom’s birthday dinner').innerText()).includes('Became a mission'), 'the row says it became a mission');
  const dueDay = linked.due_day;
  const n = await david.evaluate(async (d) => {
    const { itemsOn } = await import('/src/game/calendar.ts');
    const world = JSON.parse(localStorage.getItem('vv-demo-db-v3'));
    return itemsOn(world, d).filter((i) => (i.kind === 'task' ? i.task.title : i.kind === 'mission' ? i.mission.title : '') === 'Plan Mom’s birthday dinner').map((i) => i.kind);
  }, dueDay);
  ok(JSON.stringify(n) === '["mission"]', 'in the calendar it shows once, as the mission');

  // ── the week opens a day in the calendar, with to-dos and bills on it ──
  await david.click(`.week-day[data-day="${plus(2)}"]`);
  await david.waitForSelector('.calendar');
  ok(await david.locator(`.cal-day.sel[data-day="${plus(2)}"]`).count() === 1, 'a day of the week opens in the calendar');
  ok(await david.locator('.cal-row.todo', { hasText: 'Laundry' }).count() === 1, 'the chore is on that calendar day');
  await david.locator('.cal-row.todo', { hasText: 'Laundry' }).click();
  ok(await david.locator('.task-sheet').isVisible(), 'and opens the to-do');

  ok(errs.length === 0, `no page errors ${errs.join(' | ')}`);
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL OK');
  process.exit(failed ? 1 : 0);
})();
