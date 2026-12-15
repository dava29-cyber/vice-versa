// End-to-end check of My places, achievement gifts and savings in demo mode (two tabs = two phones).
// Usage: start `npx vite --port 5173`, then `node scripts/e2e-features.cjs [places|gifts|savings]...`
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/';
const only = process.argv.slice(2);
const want = (x) => only.length === 0 || only.includes(x);
const SHOTS = process.env.SHOTS || __dirname + '/../shots';
require('node:fs').mkdirSync(SHOTS, { recursive: true });
const results = {};
const ok = (k, v) => { results[k] = v; };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'], deviceScaleFactor: 1 });
  const errors = [];
  const open = async (player) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(player + ': ' + e.message));
    p.on('dialog', (d) => d.accept());
    if (player === 'aislinn') await p.addInitScript(() => sessionStorage.setItem('vv-demo-player', 'demo-aislinn'));
    await p.goto(BASE + '?demo');
    await p.waitForTimeout(2200);
    if (await p.$('.recap')) await p.click('.recap .btn.primary');
    return p;
  };
  const david = await open('david');
  await david.evaluate(() => { localStorage.clear(); });
  await david.reload(); await david.waitForTimeout(2200);
  if (await david.$('.recap')) await david.click('.recap .btn.primary');
  const aislinn = await open('aislinn');

  if (want('places')) {
    await david.bringToFront();
    await david.click('.tab >> text=Phone');
    ok('seededPlaces', await david.$$eval('.place-row', (r) => r.length));
    await david.click('text=Add a place');
    await david.waitForSelector('.pick-search input');
    await david.click('text=Set location here');
    await david.waitForSelector('.place-sheet', { timeout: 8000 });
    await david.fill('.place-sheet input[placeholder="e.g. Office"]', 'Climbing gym');
    await david.click('.place-sheet .chip >> text=Gym');
    await david.click('.place-sheet .btn.primary');
    await david.waitForTimeout(600);
    ok('placesAfterAdd', await david.$$eval('.place-row', (r) => r.length));
    await david.click('.tab >> text=Map');
    await david.waitForTimeout(1500);
    ok('placePins', await david.$$eval('.place-pin', (r) => r.length));
    await david.screenshot({ path: SHOTS + '/f-places-map.png' });
    await david.click('.tab-plus');
    await david.click('.cat-tile >> nth=0');
    await david.click('.place-chip >> text=Climbing gym');
    ok('composerPlace', await david.$eval('.loc-card input', (i) => i.value));
    await david.click('.composer .icon-btn[aria-label="Close"]').catch(() => david.keyboard.press('Escape'));
  }

  console.log(JSON.stringify({ results, errors }, null, 1));
  await browser.close();
  const pass =
    (!want('places') || (results.seededPlaces === 5 && results.placesAfterAdd === 6 && results.placePins === 6 && results.composerPlace === 'Climbing gym')) &&
    (!want('gifts') || (results.giftLine && results.giftOverlay && results.giftVoucher && results.giftRedeemed)) &&
    (!want('savings') || (results.savingsTotal === '$21,050' && results.savingsAfter === '$21,550' && results.goalBar)) &&
    errors.length === 0;
  process.exit(pass ? 0 : 1);
})();
