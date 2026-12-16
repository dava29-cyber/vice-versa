// Appearance: Night (default) / Day / Auto in Settings. The choice applies at once, survives a reload
// (no flash: index.html applies it before the app loads), Auto follows the phone, the map repaints,
// and cutscenes stay at night.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], colorScheme: 'dark' });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  const skipRecap = async () => { const r = p.locator('.recap .btn.primary'); if (await r.isVisible({ timeout: 2500 }).catch(() => false)) await r.click(); };
  const theme = () => p.evaluate(() => document.documentElement.dataset.theme);
  const bg = () => p.evaluate(() => getComputedStyle(document.body).backgroundColor);
  const bar = () => p.evaluate(() => document.querySelector('meta[name="theme-color"]').getAttribute('content'));

  await p.goto(BASE);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); });
  await p.goto(BASE + '&tab=phone&settings');
  await skipRecap();
  await p.waitForSelector('[role="radiogroup"][aria-label="Appearance"]', { timeout: 20000 });
  ok(await theme() === 'dark' && await bg() === 'rgb(19, 12, 38)', 'night by default');

  await p.click('[aria-label="Appearance"] >> text=Day');
  ok(await theme() === 'light' && await bg() === 'rgb(246, 241, 251)' && await bar() === '#f6f1fb', 'Day applies at once (page and browser bar)');
  await p.reload();
  const early = await p.evaluate(() => document.documentElement.dataset.theme);
  ok(early === 'light', 'and survives a reload');
  await skipRecap();
  await p.click('.phone-gear'); // a reload lands on the Phone; Settings are behind the gear

  await p.click('[aria-label="Appearance"] >> text=Auto');
  ok(await theme() === 'dark', 'Auto follows a dark phone');
  // Chromium can start a reloaded page's media query on a stale value (the emulation is re-applied after the
  // document starts), which then swallows the next change event. Say "dark" once so the page and emulator agree.
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.waitForTimeout(100);
  await p.emulateMedia({ colorScheme: 'light' });
  // the browser fires the change event on its own schedule: wait for it rather than a fixed pause
  await p.waitForFunction(() => document.documentElement.dataset.theme === 'light', null, { timeout: 3000 }).catch(() => {});
  ok(await theme() === 'light', '…and switches when the phone goes light');
  await p.emulateMedia({ colorScheme: 'dark' });
  await p.waitForTimeout(200);
  ok(await theme() === 'dark', '…and back');

  await p.click('[aria-label="Appearance"] >> text=Day');
  await p.click('.settings .push-back'); // Settings sit over the tabs: back to the Phone first
  await p.locator('.tabbar .tab').nth(0).click();
  await p.waitForTimeout(2500);
  const mapBg = await p.evaluate(() => {
    const m = document.querySelector('.maplibregl-map');
    return m ? getComputedStyle(m).backgroundColor : '';
  });
  ok(mapBg === 'rgb(241, 236, 248)', 'the map sits on daylight ground');
  await p.locator('.tabbar .tab').nth(4).click();
  await p.click('.phone-gear');
  await p.click('[aria-label="Appearance"] >> text=Night');
  await p.click('.settings .push-back');
  await p.locator('.tabbar .tab').nth(0).click();
  await p.waitForTimeout(1500);
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.maplibregl-map')).backgroundColor) === 'rgb(26, 19, 54)', 'and back to night');

  // a cutscene keeps the night whatever the theme
  await p.evaluate(() => localStorage.setItem('vv-theme', 'light'));
  await p.goto(BASE + '&tab=phone');
  await p.waitForSelector('.tabbar', { timeout: 20000 });
  const recap = await p.$('.recap');
  if (recap) ok(await recap.evaluate((el) => getComputedStyle(el).color) === 'rgb(251, 247, 255)', 'the month recap stays a night scene by day');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL OK');
  process.exit(failed ? 1 : 0);
})();
