// The Phone as an in-game phone: a short hub (status line, player card, today, six voxel tiles, places and
// rewards), in the demo, Night and Day. Every tile opens its place, Settings sit behind the gear, and the
// places and rewards that moved into sheets still work: edit and delete a place, buy, cash in, see the gifts.
// Usage: `npx vite preview --port 4173`, then BASE_URL='http://localhost:4173/?demo' node scripts/check-hub.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:4173/?demo';
const SHOTS = process.env.SHOTS || __dirname + '/../shots';
require('node:fs').mkdirSync(SHOTS, { recursive: true });
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };

const TARGET = {
  safehouse: '.safehouse',
  arcade: '.arcade',
  memories: '.memories',
  decide: '.decide',
  planner: '.plan',
  future: '.future-card',
};

(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const theme of ['dark', 'light']) {
    // A fixed afternoon in New York: the seeded deadlines sit at now + 1.5 h and now + 16 h, so near midnight both
    // land on today and the page grows by two rows. The height budget is measured on an ordinary afternoon.
    const ctx = await b.newContext({ viewport: { width: 390, height: 664 }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, timezoneId: 'America/New_York' });
    const p = await ctx.newPage();
    await p.clock.setFixedTime(new Date('2026-12-17T15:00:00-05:00'));
    p.on('pageerror', (e) => errs.push(theme + ': ' + e.message));
    await p.goto(BASE);
    await p.evaluate((th) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); localStorage.setItem('vv-theme', th); }, theme);
    const skipRecap = async () => { const r = p.locator('.recap .btn.primary'); if (await r.isVisible({ timeout: 2500 }).catch(() => false)) await r.click(); };
    const phone = async () => { await p.goto(`${BASE}&tab=phone&lang=en`); await skipRecap(); await p.waitForSelector('.phone-screen', { timeout: 20000 }); await p.waitForTimeout(300); };
    const back = async () => { await p.click('.tabbar .tab:has-text("Phone")'); await p.waitForSelector('.phone-screen'); };
    const T = `[${theme}] `;

    await phone();
    // V's contact row is counted apart: it is the one way into V (the owner wants V as a contact in the phone),
    // and in the real app it exists only once V is switched on. Everything else keeps the 1.7-screen budget.
    const h = await p.evaluate(() => { const s = document.querySelector('.phone-screen'); const v = document.querySelector('.phone-v'); return { scroll: s.scrollHeight, view: innerHeight, v: v ? v.getBoundingClientRect().height : 0 }; });
    ok(h.scroll - h.v <= 1.7 * h.view, T + `Phone is short: ${h.scroll - h.v} px (+ ${h.v} px V row) for a ${h.view} px screen (≤ 1.7× on a day with one deadline, two needs + more, dailies and next)`);
    ok(h.v > 0 && h.v <= 72, T + `V is one contact row in the phone (${h.v} px)`);
    await p.screenshot({ path: `${SHOTS}/hub-${theme}.png` });

    // ── the six tiles, each with its picture and a live line ──
    const tiles = await p.$$eval('.hub-grid .hub-tile', (els) => els.map((e) => e.getAttribute('data-hub')));
    ok(JSON.stringify(tiles) === JSON.stringify(Object.keys(TARGET)), T + 'six tiles in order: ' + tiles.join(', '));
    const art = await p.$$eval('.hub-tile img.hub-art', (imgs) => imgs.map((img) => {
      const c = document.createElement('canvas'); c.width = img.naturalWidth; c.height = img.naturalHeight;
      const g = c.getContext('2d'); g.drawImage(img, 0, 0);
      const d = g.getImageData(0, 0, c.width, c.height).data; let on = 0;
      for (let i = 3; i < d.length; i += 4) if (d[i] > 0) on++;
      return { w: img.naturalWidth, fill: on / (c.width * c.height), shown: img.getBoundingClientRect().width };
    }));
    ok(art.length === 6 && art.every((a) => a.w >= 96 && a.fill >= 0.3 && a.shown >= 40), T + 'each tile has its voxel picture ' + JSON.stringify(art.map((a) => [a.w, +a.fill.toFixed(2)])));
    const statuses = await p.$$eval('.hub-tile .hub-status', (els) => els.map((e) => e.textContent.trim()));
    ok(statuses.length === 6 && statuses.every(Boolean), T + 'each tile has a live line: ' + statuses.join(' | '));
    ok(/1 waiting on you/i.test(statuses[3]) && await p.locator('[data-hub=decide] .hub-badge').innerText() === '1', T + 'Decide says one decision waits on David, with a badge');
    const fit = await p.$$eval('.hub-tile, .hub-tile *', (els) => els.filter((e) => { const r = e.getBoundingClientRect(); const t = e.closest('.hub-tile').getBoundingClientRect(); return r.right > t.right + 1 || r.left < t.left - 1; }).length);
    ok(fit === 0, T + 'nothing spills out of a tile');

    if (theme === 'dark') {
      for (const [kind, sel] of Object.entries(TARGET)) {
        await p.click(`.hub-tile[data-hub=${kind}]`);
        const opened = await p.waitForSelector(sel, { timeout: 6000 }).then(() => true).catch(() => false);
        ok(opened, T + `${kind} opens ${sel}`);
        await p.keyboard.press('Escape').catch(() => {});
        await phone();
      }
    }

    // ── no settings on Phone; the gear opens them ──
    ok(await p.locator('.phone-screen .settings, .phone-screen .toggle-row, .phone-screen .lang-row').count() === 0, T + 'no settings on Phone');
    ok(await p.locator('.phone-gear').count() === 1, T + 'the gear is there');
    await p.click('.phone-gear');
    ok(await p.waitForSelector('.settings', { timeout: 4000 }).then(() => true).catch(() => false), T + 'the gear opens Settings');
    await phone();

    if (theme === 'dark') {
      // ── places, in their sheet ──
      ok(/3/.test(await p.locator('.phone-places').innerText()), T + 'the places row counts David’s three places');
      await p.click('.phone-places');
      await p.waitForSelector('.places-sheet .place-row');
      const names = await p.$$eval('.places-sheet .place-row', (r) => r.map((x) => x.textContent));
      ok(names.length === 5 && names.some((n) => /Office/.test(n)), T + 'all five places are listed in the sheet');
      await p.click('.places-sheet .place-row:has-text("Office") [aria-label="Edit place"]');
      ok(await p.waitForSelector('.place-sheet', { timeout: 6000 }).then(() => true).catch(() => false), T + 'Office opens for editing');
      await p.keyboard.press('Escape');
      await phone();
      await p.click('.phone-places');
      await p.click('.places-sheet .place-row:has-text("Gym") [aria-label="Delete place"]');
      await p.click('.confirm-actions .btn:last-child');
      await p.waitForTimeout(500);
      ok(!(await p.locator('.places-sheet .place-row:has-text("Gym")').count()), T + 'Gym can be deleted from the sheet');
      await p.keyboard.press('Escape');

      // ── rewards, in their sheet ──
      await phone();
      ok(/\$/.test(await p.locator('.phone-rewards').innerText()) && await p.locator('.phone-rewards .game-cash').count() === 1, T + 'the rewards row shows the cash with its coin');
      await p.click('.phone-rewards');
      await p.waitForSelector('.rewards-sheet .shop-item');
      ok(await p.locator('.rewards-sheet .shop-item .btn').count() >= 1, T + 'the shop has things to buy');
      await p.click('.rewards-sheet .voucher:has-text("You pick the movie") .btn');
      await p.click('.confirm-actions .btn:last-child');
      await p.waitForTimeout(500);
      ok(!(await p.locator('.rewards-sheet .voucher:has-text("You pick the movie")').count()), T + 'a voucher is cashed in from the sheet');
      await p.click('.rewards-sheet .seg-btn:has-text("My shop")');
      ok(await p.locator('.rewards-sheet .shop-item.add').count() === 1, T + 'my shop can be stocked');
      await p.click('.rewards-sheet .shop-item.add');
      ok(await p.waitForSelector('.rewards-sheet.add-item', { timeout: 3000 }).then(() => true).catch(() => false), T + 'stocking opens inside the sheet');
      await p.keyboard.press('Escape');

      // ── "Needs you" still routes ──
      await phone();
      const needs = await p.locator('.today-needs .today-row').count();
      const more = await p.locator('.today-more').count();
      ok(needs >= 1 && needs <= 3 && more === 1, T + `“Needs you” takes at most three rows, the last one “more” (${needs})`);
      await p.click('.today-more');
      ok(await p.locator('.today-needs .today-row').count() > needs && !(await p.locator('.today-more').count()), T + '“more” shows the rest');
      await p.click('.today-needs .need-decide');
      ok(await p.waitForSelector('.decide', { timeout: 4000 }).then(() => true).catch(() => false), T + '“decision” opens Decide');
    }
    await ctx.close();
  }
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL OK');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
