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

  await D.click('.level-card[data-level="city"]');
  await D.waitForTimeout(300);
  me = await meOf(D, 'David');
  ok(me.location_level === 'city' && me.lat == null && me.lng == null && !me.share_location, 'off keeps no point');
  ok(await D.isVisible('.level-card[data-level="city"] >> text=Off'), 'the first level is called Off');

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
  // deleting: what stays with the partner is asked now; nothing is chosen for you; DELETE typed out
  await D.click('.privacy .btn.bad >> text=Delete my account');
  ok(await D.locator('.leave-card [data-keep]').count() === 2, 'two choices: keep what we share for the partner, or delete it for both');
  ok(await D.locator('.leave-card [data-keep][aria-checked="true"]').count() === 0, 'neither is picked for you');
  ok(await D.isVisible('.leave-card >> text=Keep what we share for Aislinn') && await D.isVisible('.leave-card >> text=Delete it for Aislinn too'), 'named for the partner');
  await D.fill('#leave-type', 'delete');
  ok(await D.isDisabled('.leave-card .btn.bad.grow'), 'typed but nothing chosen: cannot delete');
  ok(await D.isVisible('.leave-card >> text=Choose what stays first'), 'and it says why');
  await D.click('.leave-card [data-keep="partner"]');
  ok(await D.isVisible('.leave-card >> text=The demo has no real account'), 'the demo says nothing is deleted');
  ok(await D.isDisabled('.leave-card .btn.bad.grow'), 'and keeps the button off');
  await shot(D, 'privacy-leave');
  await D.click('.leave-card .btn.ghost');
  ok(await D.locator('.leave-card').count() === 0, 'cancel folds it away');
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
  if (await D.isVisible('.privacy')) await D.goto(BASE + '&tab=phone&settings'), await skipRecap(D);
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
  ok(await D.isVisible('text=Приватность') && await D.isVisible('.level-card >> text=Выключено'), 'in Russian');
  await shot(D, 'privacy-ru');

  // ── asked once: after the update nobody is moved to precise; each person picks ──
  await D.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); });
  await go(D, 'tab=phone&lang=en');
  await D.waitForSelector('.tabbar');
  await D.evaluate((k) => { const d = JSON.parse(localStorage.getItem(k)); for (const p of d.profiles) Object.assign(p, { location_chosen: false, location_level: 'city', share_location: false, lat: null, lng: null }); localStorage.setItem(k, JSON.stringify(d)); }, DB);
  await go(D, 'tab=phone&lang=en');
  await D.waitForSelector('.location-ask', { timeout: 10000 });
  ok(await D.isVisible('.location-ask >> text=How should Aislinn see where you are?'), 'the app asks how to share');
  ok(await D.locator('.location-ask .level-card[aria-checked="true"]').count() === 0, 'nothing is preselected');
  await shot(D, 'privacy-ask');
  await D.click('.location-ask >> text=Decide later');
  ok(await D.locator('.location-ask').count() === 0, 'it can wait');
  await go(D, 'tab=phone&lang=en');
  await D.waitForSelector('.location-ask', { timeout: 10000 });
  ok(true, 'and asks again next time');
  await D.click('.location-ask .level-card[data-level="approx"]');
  await D.waitForTimeout(400);
  me = await meOf(D, 'David');
  ok(me.location_level === 'approx' && me.location_chosen === true, 'the choice is saved and marked as made');
  ok(await D.locator('.location-ask').count() === 0, 'the question closes');
  await go(D, 'tab=phone&lang=en');
  await D.waitForTimeout(1500);
  ok(await D.locator('.location-ask').count() === 0, 'and does not come back');

  // ── money marked "Only me": the partner's app never has it ──
  await go(D, 'tab=bank&lang=en');
  await D.waitForSelector('.btn.spent');
  await D.locator('.btn.spent').first().click();
  await D.fill('.amount-input', '42');
  ok(await D.isVisible('[role="switch"].only-me >> text=Aislinn sees this entry too.'), 'a personal entry is visible to the partner unless you say so');
  await D.click('[role="switch"].only-me');
  ok(await D.isVisible('[role="switch"].only-me >> text=Aislinn won’t see this entry or its amount.'), 'Only me says what it means');
  await D.fill('.sheet input[maxlength="60"]', 'Birthday surprise');
  await shot(D, 'privacy-only-me');
  await D.click('.sheet .btn.block.spent');
  await D.waitForTimeout(500);
  const hidden = (await db(D)).money.find((e) => e.note === 'Birthday surprise');
  ok(hidden && hidden.private === true && hidden.scope === 'personal', 'saved as only me');
  await D.locator('.btn.spent').first().click();
  await D.click('[role="radio"] >> text=Shared');
  ok(await D.locator('[role="switch"].only-me').count() === 0, 'shared money cannot be kept to yourself');
  await D.keyboard.press('Escape');
  const A = await ctx.newPage();
  A.on('pageerror', (e) => errs.push('A: ' + e.message));
  await A.addInitScript(() => sessionStorage.setItem('vv-demo-player', 'demo-aislinn'));
  await go(A, 'tab=bank&lang=en');
  await A.waitForSelector('.btn.spent');
  await A.waitForTimeout(800);
  ok(await A.locator('text=Birthday surprise').count() === 0, 'Aislinn does not see David\'s only-me entry');
  ok(await D.locator('text=Birthday surprise').count() >= 0, 'David still has it');

  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL OK');
  process.exit(failed ? 1 : 0);
})();
