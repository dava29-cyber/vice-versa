// Settings → Privacy in the demo: the three location levels (precise asks first), what reaches the partner's
// map, the city picked by hand (Photon answered by a stub), the clock, the data download, the couple's mode,
// and the old share switch being gone.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
const DB = 'vv-demo-db-v3';
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };
const shot = (p, name) => (process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null);

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], acceptDownloads: true, ...(process.env.SHOTS ? { deviceScaleFactor: 2 } : {}) });
  await ctx.route(/photon\.komoot\.io\/api/, (r) => r.fulfill({
    contentType: 'application/json',
    body: JSON.stringify({ features: [{ properties: { name: 'Kyiv', country: 'Ukraine' }, geometry: { coordinates: [30.5234567, 50.4501234] } }] }),
  }));
  const errs = [];
  const skipRecap = async (p) => { const r = p.locator('.recap .btn.primary'); if (await r.isVisible({ timeout: 2500 }).catch(() => false)) await r.click(); };
  const go = async (p, q) => { await p.goto(BASE + (q ? '&' + q : '')); await skipRecap(p); };
  const db = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
  const meOf = async (p, name) => (await db(p)).profiles.find((x) => x.name === name);

  const D = await ctx.newPage();
  D.on('pageerror', (e) => errs.push('D: ' + e.message));
  await go(D);
  await D.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await go(D, 'tab=phone&privacy');
  await D.waitForSelector('.privacy', { timeout: 20000 });
  ok(true, 'a ?privacy link opens the Privacy screen');
  ok(await D.locator('.level-card').count() === 3, 'three location levels');
  ok(await D.locator('.level-card[aria-checked="true"]').textContent().then((t) => t.includes('Precise')), 'David shares precisely in the demo');
  await shot(D, 'privacy-top');

  await D.click('.level-card >> text=Approximate');
  await D.waitForTimeout(300);
  let me = await meOf(D, 'David');
  ok(me.location_level === 'approx', 'switch to approximate');
  ok(me.lat === Number(me.lat.toFixed(2)) && Math.abs(Math.round(me.lat / 0.02) * 0.02 - me.lat) < 1e-9, 'the stored point is on the ~2 km grid');

  await D.click('.level-card >> text=City only');
  await D.waitForTimeout(300);
  me = await meOf(D, 'David');
  ok(me.location_level === 'city' && me.lat == null && me.lng == null && !me.share_location, 'city only keeps no point');

  await D.click('.level-card >> text=Precise');
  ok(await D.isVisible('.confirm >> text=Share your exact spot?'), 'precise asks first');
  await D.click('.confirm .btn.ghost');
  await D.waitForTimeout(200);
  ok((await meOf(D, 'David')).location_level === 'city', 'backing out changes nothing');
  await D.click('.level-card >> text=Precise');
  await D.click('.confirm-actions .btn:not(.ghost)');
  await D.waitForTimeout(300);
  ok((await meOf(D, 'David')).location_level === 'precise', 'confirmed: precise');

  await D.fill('.privacy input[aria-label="Search a city…"]', 'Kyiv');
  await D.waitForSelector('.city-result', { timeout: 5000 });
  await D.click('.city-result');
  await D.waitForTimeout(300);
  me = await meOf(D, 'David');
  ok(me.city === 'Kyiv' && me.city_lat === 50.45 && me.city_lng === 30.52, 'city picked by hand, point rounded to ~1 km');

  const zone = await D.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone);
  ok((await D.locator('.privacy .card.row >> nth=-1').textContent()).includes(zone) && (await meOf(D, 'David')).time_zone === zone, 'the clock follows this phone (' + zone + ')');
  ok(await D.locator('.privacy .btn.bad').count() === 0 && await D.isVisible('text=Reset demo below clears it'), 'no account to delete in the demo, it says how to clear');
  await shot(D, 'privacy-mid');

  const [dl] = await Promise.all([D.waitForEvent('download'), D.click('text=Download my data')]);
  const file = await dl.path();
  const data = JSON.parse(require('node:fs').readFileSync(file, 'utf8'));
  ok(data.me?.name === 'David' && data.partner?.name === 'Aislinn' && data.partner.lat === undefined && Array.isArray(data.missions), 'the download holds my data and only my partner\'s name');
  ok(/^vice-versa-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()), 'dated file name');
  await D.locator('.privacy').evaluate((el) => el.closest('.sheet-body, .sheet')?.scrollTo?.(0, 99999));
  await shot(D, 'privacy-bottom');

  await D.keyboard.press('Escape');
  await D.waitForTimeout(400);
  if (await D.isVisible('.privacy')) await D.goto(BASE + '&tab=phone'), await skipRecap(D);
  ok(await D.locator('text=Share my location').count() === 0, 'the old on/off switch is gone');
  ok(await D.isVisible('.privacy-row >> text=Location: Precise'), 'the Settings row shows the level');
  await D.click('[role="radio"] >> text=Together');
  await D.waitForTimeout(300);
  ok((await db(D)).crew.mode === 'together', 'the couple\'s mode is saved');

  // Aislinn shares approximately in the demo: David's map shows a neighbourhood, not a dot
  await go(D, 'tab=map');
  await D.waitForSelector('.player-blip', { timeout: 20000 });
  ok(await D.locator('.player-blip.approx').count() === 1, 'an approximate partner is an area on the map');
  ok(await D.isVisible('.player-blip.approx >> text=/Aislinn ≈ 2.km/'), 'and says so');
  await D.waitForTimeout(1500); await shot(D, 'privacy-map');

  // the same screen in Russian
  await D.evaluate(() => { localStorage.clear(); sessionStorage.clear(); }); // the profile's language leads; a fresh demo takes ?lang
  await go(D, 'tab=phone&privacy&lang=ru');
  await D.waitForSelector('.privacy', { timeout: 20000 });
  ok(await D.isVisible('text=Приватность') && await D.isVisible('.level-card >> text=Только город'), 'in Russian');
  await shot(D, 'privacy-ru');

  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL OK');
  process.exit(failed ? 1 : 0);
})();
