// Jobs redesign: one segmented control (views), filter chips with counts, mission rows without the stripe,
// game cash as GameCash, empty states through EmptyState, and no second primary "+ New" beside the tab bar's +.
// Usage: BASE_URL='http://localhost:4175/?demo' node scripts/check-jobs.cjs
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
const url = (q) => BASE + (BASE.includes('?') ? '&' : '?') + q;
let fails = 0;
const innerW = (w) => w - 2 * 16 - 2 * 12 - 44 - 12;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };

(async () => {
  const browser = await chromium.launch();
  for (const [width, lang] of [[390, 'en'], [320, 'en'], [320, 'ru'], [320, 'uk']]) {
    const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'], viewport: { width, height: 760 }, deviceScaleFactor: 1 });
    const p = await ctx.newPage();
    const errors = []; p.on('pageerror', (e) => errors.push(e.message));
    await p.addInitScript(() => { localStorage.setItem('vv-jobs-view', 'list'); });
    await p.addInitScript((lg) => localStorage.setItem('vv-lang', lg), lang);
    await p.goto(url('tab=jobs&lang=' + lang));
    await p.waitForSelector('.job-row', { timeout: 15000 });
    await p.waitForTimeout(1200);
    if (await p.$('.recap')) { await p.click('.recap .btn.primary'); await p.waitForTimeout(400); }
    const tag = `@${width} ${lang}: `;
    ok((await p.$$('.screen .seg')).length === 1, tag + 'one segmented control on the missions view');
    ok((await p.$$('.screen-head')).length === 1, tag + 'the shared screen header');
    ok((await p.$$('.screen-head .btn.primary')).length === 0, tag + 'no second "+ New" beside the tab bar +');
    const chips = await p.$$eval('.jobs-filter .chip', (cs) => cs.map((c) => ({ text: c.textContent, top: c.getBoundingClientRect().top, on: c.classList.contains('on'), pressed: c.getAttribute('aria-pressed') })));
    ok(chips.length === 3, tag + 'three filter chips');
    ok(chips.length === 3 && new Set(chips.map((c) => Math.round(c.top))).size === 1, tag + 'filter chips on one line');
    ok(chips.some((c) => c.on && c.pressed === 'true'), tag + 'the selected chip is pressed');
    ok(await p.$$eval('.jobs-filter .chip', (cs) => cs.every((c) => c.getBoundingClientRect().right <= innerWidth - 8)), tag + 'filter chips fit inside the screen');
    // nothing in a row is cut in the middle: a meta item is either fully inside the row or wrapped out of sight
    const clipped = await p.$$eval('.job-meta-item, .job-kicker .status-tag', (els) => els.filter((e) => { const b = e.getBoundingClientRect(), box = e.parentElement.getBoundingClientRect(); const visible = b.top < box.bottom - 2; return visible && b.right > box.right + 1; }).map((e) => e.textContent.trim()));
    ok(clipped.length === 0, tag + 'no meta item or status tag cut off at the edge ' + clipped.join(' | '));
    const titles = await p.$$eval('.job-row .job-title', (ts) => ts.map((t) => t.getBoundingClientRect().width));
    ok(Math.min(...titles) >= innerW(width) * 0.9, tag + 'titles get most of the row width (' + Math.round(Math.min(...titles)) + ' px)');
    const rows = await p.$$eval('.job-row', (rs) => rs.map((r) => ({ cash: !!r.querySelector('.game-cash'), stripe: !!r.querySelector('.job-row-stripe'), h: r.getBoundingClientRect().height, metaLines: (() => { const m = r.querySelector('.job-meta'); if (!m) return 0; const range = document.createRange(); range.selectNodeContents(m); const box = m.getBoundingClientRect(); const tops = [...range.getClientRects()].filter((x) => x.height > 0 && x.top < box.bottom - 2 && x.bottom > box.top + 2).map((x) => x.top + x.height / 2).sort((a, b) => a - b); return tops.reduce((n, y, i) => n + (i === 0 || y - tops[i - 1] > 8 ? 1 : 0), 0); })() })));
    ok(rows.length > 0 && rows.every((r) => r.cash), tag + 'every mission row shows its reward as game cash');
    ok(rows.every((r) => !r.stripe), tag + 'no coloured stripe on the rows');
    ok(rows.every((r) => r.metaLines === 1), tag + 'one meta line per row (' + rows.map((r) => r.metaLines).join(',') + ')');
    ok(Math.max(...rows.map((r) => r.h)) <= 96, tag + 'rows at most 96 px tall (' + Math.max(...rows.map((r) => Math.round(r.h))) + ')');
    for (const f of [1, 2]) {
      await p.click(`.jobs-filter .chip >> nth=${f}`); await p.waitForTimeout(250);
      const empty = (await p.$$('.job-row')).length === 0;
      if (empty) ok(!!(await p.$('.empty-state')), tag + f + ': empty list uses the shared empty state');
    }
    // an empty list on a fresh filter: Sent from Aislinn is usually empty; force it by checking any empty .card.center leftover
    ok((await p.$$('.screen .card.center.dim')).length === 0, tag + 'no old card-style empty boxes');
    await p.click('.jobs-filter .chip >> nth=0'); await p.waitForTimeout(200);
    await p.evaluate(() => document.documentElement.setAttribute('data-theme', 'light'));
    const off = await p.$eval('.job-row .stars svg:last-child', (s) => getComputedStyle(s).stroke);
    ok(!/255, 255, 255/.test(off), tag + 'empty stars are not white on the light theme (' + off + ')');
    ok(errors.length === 0, tag + 'no page errors ' + errors.join(' | '));
    await ctx.close();
  }
  await browser.close();
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
