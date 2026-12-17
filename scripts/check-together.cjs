// Together: couple achievements for shared goals, and the safehouse items they open, seen by both partners.
// Runs on the demo: BASE_URL='http://localhost:5173/?demo' node scripts/check-together.cjs
const { chromium, devices } = require('playwright');
const out = require('os').tmpdir() + '/';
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
  await david.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); localStorage.setItem('vv-safehouse-hint', '1'); });
  const aislinn = await ctx.newPage();
  aislinn.on('pageerror', (e) => errs.push(e.message));
  await aislinn.addInitScript(() => sessionStorage.setItem('vv-demo-player', 'demo-aislinn'));
  const skipRecap = async (p) => { const r = p.locator('.recap .btn.primary'); if (await r.isVisible({ timeout: 2500 }).catch(() => false)) await r.click(); };
  const go = async (p, tab) => { await p.goto(`${BASE}&tab=${tab}&lang=en`); await skipRecap(p); await p.waitForSelector('.tabbar', { timeout: 20000 }); };
  const db = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('vv-demo-db-v3')));
  const setDb = (p, d) => p.evaluate((x) => localStorage.setItem('vv-demo-db-v3', JSON.stringify(x)), d);
  const card = (p, title) => p.locator('.ach-together .ach', { hasText: title });
  const shop = async (p) => {
    await go(p, 'map');
    await p.click('.safehouse-btn');
    await p.waitForSelector('.safehouse canvas.room-canvas');
    await p.click('.safehouse-bottom >> text=Shop');
    await p.waitForSelector('[data-shop-item="album_shelf"]');
  };

  // ── locked at first ──
  await go(david, 'progress');
  await david.waitForSelector('.ach-together');
  ok(await david.locator('.ach-together .ach').count() === 3, 'three couple achievements under Together');
  ok(await david.isVisible('.section-title >> text=/^Together/i'), 'with their own heading');
  // ── Stats is short: unlocked achievements first, the plain locked ones folded behind "+N locked" ──
  // measured in screens of the installed app on an iPhone (844 pt tall), as the 3.14-screen baseline was
  const statsH = await david.evaluate(() => document.querySelector('.screen').scrollHeight / 844);
  ok(statsH <= 2.2, `Stats scrolls at most 2.2 phone screens (${statsH.toFixed(2)}, was 3.14)`);
  const mine = david.locator('.ach-mine');
  ok(await mine.locator('.ach:not(.on):not(.has-gift)').count() === 0, 'plain locked achievements are folded by default');
  const firstLocked = await mine.locator('.ach').evaluateAll((as) => as.findIndex((a) => !a.classList.contains('on')));
  const lastOn = await mine.locator('.ach').evaluateAll((as) => as.map((a) => a.classList.contains('on')).lastIndexOf(true));
  ok(firstLocked === -1 || lastOn < firstLocked, 'unlocked ones come first');
  await david.click('.ach-more');
  ok(await mine.locator('.ach:not(.on):not(.has-gift)').count() > 0, '"+N locked" opens them in place');
  ok(await david.locator('.career .stat').count() === 3, 'career shows three key numbers');
  await david.click('.career-more');
  ok(await david.locator('.career-sheet .stat').count() === 3, 'and the other three in a sheet');
  await david.click('.sheet [aria-label=Close], .sheet-close').catch(() => david.keyboard.press('Escape'));
  await david.waitForTimeout(300);
  ok(await david.locator('.screen .cash').count() === 0, 'game cash on Stats is GameCash');
  const mem0 = (await db(david)).memories.length;
  ok(mem0 < 10, `the demo starts with ${mem0} memories, short of a scrapbook`);
  ok(!(await card(david, 'Scrapbook').getAttribute('class')).includes(' on'), 'Scrapbook is locked');
  ok(await card(david, 'Scrapbook').locator('.xpbar').count() >= 1, 'and shows how far along it is');
  await david.locator('.ach-together').scrollIntoViewIfNeeded();
  await david.screenshot({ path: out + 'together-locked.png', fullPage: false });
  await shop(david);
  ok(await david.locator('[data-shop-item="album_shelf"] .room-lock').count() === 1, 'the album shelf is locked in the shop');
  ok(await david.isVisible('[data-shop-item="album_shelf"] >> text=/Together: .Scrapbook./'), 'and says which shared goal opens it');
  ok(await david.locator('[data-shop-item="vision_board"] .room-lock').count() === 1, 'the vision board is locked');
  ok(await david.locator('[data-shop-item="table_chess"] .room-lock').count() === 1, 'the chess table is locked');

  // ── Aislinn adds memories until there are ten (straight into the demo store, as the app would) ──
  const d = await db(david);
  const base = d.memories[0];
  for (let i = d.memories.length; i < 10; i++)
    d.memories.push({ ...base, id: 'mem-test-' + i, created_by: 'demo-aislinn', title: 'Test memory ' + i, photos: [], lat: null, lng: null, place_name: '' });
  await setDb(david, d);

  // ── both of them see it open ──
  await go(aislinn, 'progress');
  await aislinn.waitForSelector('.ach-together');
  ok((await card(aislinn, 'Scrapbook').getAttribute('class')).includes(' on'), 'Aislinn sees Scrapbook unlocked');
  await go(david, 'progress');
  await david.waitForSelector('.ach-together');
  ok((await card(david, 'Scrapbook').getAttribute('class')).includes(' on'), 'and so does David: one set for the two of them');
  ok(!(await card(david, 'Dream come true').getAttribute('class')).includes(' on'), 'the others stay locked');

  // ── David buys the album shelf with his own mission cash ──
  await shop(david);
  ok(await david.locator('[data-shop-item="album_shelf"] .room-lock').count() === 0, 'the album shelf is open in the shop');
  ok(await david.locator('[data-shop-item="vision_board"] .room-lock').count() === 1, 'the vision board is still locked');
  await david.click('[data-shop-item="album_shelf"] .btn');
  await david.click('.confirm .btn.primary');
  await david.waitForFunction(() => JSON.parse(localStorage.getItem('vv-demo-db-v3')).room.some((r) => r.item_key === 'album_shelf'));
  ok(true, 'bought');
  await david.click('.sheet [aria-label=Close], .sheet-close').catch(() => {});
  await david.waitForTimeout(600);
  ok(await david.locator('.sr-only [data-item="album_shelf"]').count() === 1, 'the album shelf stands in the room');

  // ── the other two open with their goals; show all three in the room for the picture ──
  const d2 = await db(david);
  const now = new Date().toISOString();
  d2.futures = (d2.futures || []).map((g, i) => (i === 0 ? { ...g, done_at: now } : g));
  if (!d2.futures.some((g) => g.done_at)) console.log('  (no future goal in the demo to mark reached)');
  for (const key of ['vision_board', 'table_chess']) {
    for (const r of d2.room) if (r.item_key === (key === 'vision_board' ? 'poster_movie' : 'table_glass')) r.placed = false;
    d2.room.push({ id: 'room-test-' + key, crew_id: d2.crew.id, item_key: key, bought_by: 'demo-david', price: 0, placed: true, created_at: now });
  }
  await setDb(david, d2);
  await go(aislinn, 'progress');
  await aislinn.waitForSelector('.ach-together');
  ok((await card(aislinn, 'Dream come true').getAttribute('class')).includes(' on'), 'a reached Future goal unlocks Dream come true');
  await aislinn.locator('.ach-together').scrollIntoViewIfNeeded();
  await aislinn.screenshot({ path: out + 'together-open.png' });
  await go(aislinn, 'map');
  await aislinn.click('.safehouse-btn');
  await aislinn.waitForSelector('.safehouse canvas.room-canvas');
  await aislinn.waitForTimeout(800);
  for (const k of ['album_shelf', 'vision_board', 'table_chess']) ok(await aislinn.locator(`.sr-only [data-item="${k}"]`).count() === 1, `Aislinn sees the ${k} in the room`);
  await aislinn.screenshot({ path: out + 'together-room.png' });
  // a closer look at each new thing: a double tap zooms in where it is drawn
  for (const k of ['album_shelf', 'vision_board', 'table_chess']) {
    const at = await aislinn.getAttribute(`.sr-only [data-item="${k}"]`, 'data-at');
    const [lx, ly] = at.split(',').map((v) => parseFloat(v) / 100);
    const r = await aislinn.locator('.room-layer').boundingBox();
    const x = r.x + r.width * lx, y = r.y + r.height * ly;
    await aislinn.mouse.click(x, y); await aislinn.waitForTimeout(80); await aislinn.mouse.click(x, y);
    await aislinn.waitForTimeout(700);
    await aislinn.screenshot({ path: out + `together-${k}.png` });
    const v = await aislinn.locator('.room-view').boundingBox();
    await aislinn.mouse.click(v.x + v.width / 2, v.y + v.height / 2); await aislinn.waitForTimeout(80); await aislinn.mouse.click(v.x + v.width / 2, v.y + v.height / 2);
    await aislinn.waitForTimeout(700);
    if (await aislinn.$('.safehouse-caption')) await aislinn.click('.safehouse-caption [aria-label=Close]');
  }

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL OK');
  process.exit(failed ? 1 : 0);
})();
