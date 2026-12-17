// The map's layout: chat and bell stay at the top with the player card; Safehouse, "center on me" and memory lane
// sit at the bottom right, within thumb reach, in one row above the mission cards; the demo pill and the map
// credits share that row without touching the buttons; the place card and mission cards fit a 320 px screen;
// the map is a labelled region with a text summary for screen readers.
// Usage: `npm run build && npx vite preview --port 4173`, then
//   BASE_URL='http://localhost:4173/?demo' node scripts/check-map.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:4173/?demo';
let fails = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) fails++; };

(async () => {
  const b = await chromium.launch();
  const errs = [];
  for (const [w, h, theme, lang] of [[390, 664, 'dark', 'en'], [320, 568, 'light', 'ru']]) {
    const T = `[${w}×${h} ${theme} ${lang}] `;
    const ctx = await b.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, hasTouch: true, isMobile: true, timezoneId: 'America/New_York' });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(BASE);
    await p.evaluate(([th, l]) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', l); localStorage.setItem('vv-theme', th); }, [theme, lang]);
    await p.goto(`${BASE}&tab=map`);
    await p.waitForSelector('.map-screen .hud-top', { timeout: 20000 });
    // the month's money recap can open once the world has loaded: wait it out and close it
    const r = p.locator('.recap .btn.primary');
    for (let i = 0; i < 10; i++) { if (await r.isVisible().catch(() => false)) { await r.click(); break; } await p.waitForTimeout(400); }
    // the credits join the bottom row once the map's style has loaded
    await p.waitForSelector('.map-toolbar .maplibregl-ctrl-attrib', { timeout: 10000 }).catch(() => {});
    await p.waitForTimeout(500);

    const top = await p.evaluate(() => [...document.querySelectorAll('.hud-top .chat-btn, .hud-top .bell')].length);
    ok(top === 2, T + `chat and bell stay at the top (${top})`);

    const ctl = await p.evaluate(() => [...document.querySelectorAll('.map-controls > button')].map((e) => { const r = e.getBoundingClientRect(); return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, w: r.width, h: r.height, label: e.getAttribute('aria-label') }; }));
    ok(ctl.length === 3, T + `three controls in the bottom cluster (${ctl.map((c) => c.label).join(', ')})`);
    ok(ctl.length === 3 && ctl.every((c) => c.top >= 0.55 * h), T + `controls are in the lower part of the screen (tops ${ctl.map((c) => Math.round(c.top)).join('/')} ≥ ${Math.round(0.55 * h)})`);
    ok(ctl.length === 3 && ctl.every((c) => c.w >= 44 && c.h >= 44), T + `controls are at least 44 px (${ctl.map((c) => `${Math.round(c.w)}×${Math.round(c.h)}`).join(' ')})`);
    ok(ctl.length === 3 && ctl.every((c) => c.right <= w - 8), T + 'controls stay inside the screen edge');

    const strip = await p.evaluate(() => { const s = document.querySelector('.job-strip'); return s ? s.getBoundingClientRect().top : null; });
    ok(strip != null && ctl.length === 3 && ctl.every((c) => c.bottom <= strip - 4), T + 'controls sit above the mission cards');

    // the demo pill and the credits button share the row and touch nothing
    const boxes = await p.evaluate(() => ['.map-toolbar .demo-tag', '.map-toolbar .maplibregl-ctrl-attrib'].map((s) => { const e = document.querySelector(s); if (!e) return null; const r = e.getBoundingClientRect(); return { s, left: r.left, right: r.right, top: r.top, bottom: r.bottom }; }));
    ok(boxes.every(Boolean), T + 'demo pill and map credits are in the bottom row' + (boxes.every(Boolean) ? '' : ' ' + JSON.stringify(boxes) + ' credits in: ' + await p.evaluate(() => document.querySelector('.maplibregl-ctrl-attrib')?.parentElement?.className)));
    const hit = (a, c) => a.left < c.right && c.left < a.right && a.top < c.bottom && c.top < a.bottom;
    ok(boxes.every(Boolean) && ctl.length === 3 && boxes.every((bx) => ctl.every((c) => !hit(bx, c))) && !(boxes[0] && boxes[1] && hit(boxes[0], boxes[1])), T + 'demo pill, credits and buttons do not overlap');
    const credits = await p.evaluate(() => { const e = document.querySelector('.maplibregl-ctrl-attrib'); return e ? { compact: e.classList.contains('maplibregl-compact'), open: e.classList.contains('maplibregl-compact-show') } : null; });
    ok(credits && credits.compact && !credits.open, T + 'map credits are folded into their (i) button');

    const cards = await p.evaluate(() => [...document.querySelectorAll('.job-card')].slice(0, 1).map((e) => e.getBoundingClientRect().width));
    ok(cards.length && cards.every((cw) => cw <= w - 24), T + `a mission card fits the screen (${cards.map(Math.round)})`);

    const region = await p.evaluate(() => { const m = document.querySelector('.map-screen'); const s = m?.querySelector('.map-summary'); return { role: m?.getAttribute('role'), label: m?.getAttribute('aria-label'), summary: s?.textContent ?? '' }; });
    ok(region.role === 'region' && !!region.label, T + `the map is a labelled region (“${region.label}”)`);
    ok(/\d/.test(region.summary), T + `with a text summary (“${region.summary}”)`);

    // the memory-lane toggle stays a toggle
    const lane = p.locator('.map-controls > button').nth(2);
    await lane.click();
    ok(await p.locator('.map-mode-tag').isVisible(), T + 'memory lane turns on');
    ok((await lane.getAttribute('aria-pressed')) === 'true', T + 'and says so (aria-pressed)');
    await lane.click();

    // a place: its card replaces the cards, fits the screen, offers "Plan here", and the controls stay above it
    await p.locator('.place-pin').first().evaluate((e) => e.click());
    await p.waitForSelector('.place-card', { timeout: 5000 });
    const pc = await p.evaluate(() => { const c = document.querySelector('.place-card').getBoundingClientRect(); const ctl = [...document.querySelectorAll('.map-controls > button')].map((e) => e.getBoundingClientRect().bottom); return { left: c.left, right: c.right, top: c.top, ctl, plan: document.querySelector('.place-card .btn.primary')?.textContent }; });
    ok(pc.left >= 0 && pc.right <= w, T + `the place card fits the width (${Math.round(pc.left)}…${Math.round(pc.right)})`);
    ok(!!pc.plan, T + `the place card offers “${pc.plan}”`);
    ok(pc.ctl.length === 3 && pc.ctl.every((bt) => bt <= pc.top - 4), T + 'controls stay above the place card');
    await p.click('.place-card [aria-label]');
    ok(await p.locator('.job-strip').isVisible(), T + 'closing the place brings the mission cards back');
    await ctx.close();
  }
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(fails ? `${fails} FAILED` : 'ALL OK');
  process.exit(fails ? 1 : 0);
})();
