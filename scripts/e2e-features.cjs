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
  // the app asks in its own dialog before buying or cashing in: say yes
  const yes = async (p) => { await p.waitForSelector('.confirm', { timeout: 3000 }).catch(() => {}); if (await p.$('.confirm')) await p.click('.confirm-actions .btn:last-child'); };
  const david = await open('david');
  await david.evaluate(() => { localStorage.clear(); });
  await david.reload(); await david.waitForTimeout(2200);
  if (await david.$('.recap')) await david.click('.recap .btn.primary');
  const aislinn = await open('aislinn');

  if (want('places')) {
    await david.bringToFront();
    await david.click('.tab >> text=Phone');
    await david.click('.phone-places'); await david.waitForSelector('.places-sheet .place-row');
    ok('seededPlaces', await david.$$eval('.place-row', (r) => r.length));
    await david.click('.places-sheet >> text=Add a place');
    await david.waitForSelector('.pick-search input');
    await david.click('text=Set location here');
    await david.waitForSelector('.place-sheet', { timeout: 8000 });
    await david.fill('.place-sheet input[placeholder="e.g. Office"]', 'Climbing gym');
    await david.click('.place-sheet .chip >> text=Gym');
    await david.click('.place-sheet .btn.primary');
    await david.waitForTimeout(600);
    await david.click('.phone-places'); await david.waitForSelector('.places-sheet .place-row');
    ok('placesAfterAdd', await david.$$eval('.place-row', (r) => r.length));
    await david.keyboard.press('Escape'); await david.waitForTimeout(300);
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

  if (want('gifts')) {
    // David promises Aislinn a gift for "Big Spender" (buy something in the Reward Shop)
    await david.bringToFront();
    await david.click('.tab >> text=Stats');
    await david.click('.seg-btn >> text=Aislinn');
    await david.click('.ach:has-text("Big Spender") >> text=Set a gift');
    await david.fill('.gift-sheet input', 'Movie night, my treat');
    await david.click('.gift-sheet .btn.primary');
    await david.waitForTimeout(500);
    // Aislinn sees the promised gift on her own achievement
    await aislinn.bringToFront();
    await aislinn.waitForTimeout(800);
    await aislinn.click('.tab >> text=Stats');
    ok('giftLine', (await aislinn.textContent('.ach:has-text("Big Spender")')).includes('Movie night, my treat'));
    // she unlocks it by buying something in David's shop
    await aislinn.click('.tab >> text=Phone');
    await aislinn.click('.phone-rewards');
    await aislinn.click('.shop-item .btn.good >> nth=0');
    await yes(aislinn);
    await aislinn.waitForSelector('.ov-gift', { timeout: 8000 }).then(() => ok('giftOverlay', true)).catch(() => ok('giftOverlay', false));
    await aislinn.waitForTimeout(600);
    await aislinn.screenshot({ path: SHOTS + '/f-gift-unlocked.png' });
    if (await aislinn.$('.ov-gift')) await aislinn.click('.ov-gift .btn.primary');
    await aislinn.waitForTimeout(400);
    ok('giftVoucher', !!(await aislinn.$('.voucher.gift:has-text("Movie night, my treat")')));
    await aislinn.click('.voucher.gift:has-text("Movie night, my treat") >> text=Cash in');
    await yes(aislinn);
    await aislinn.waitForTimeout(600);
    ok('giftRedeemed', !(await aislinn.$('.voucher.gift:has-text("Movie night, my treat")')));
    await aislinn.keyboard.press('Escape'); await aislinn.waitForTimeout(300); // close Rewards
  }

  if (want('savings')) {
    // seeded: Joint $10,600 + David $4,150 + Aislinn $6,300 = $21,050
    await david.bringToFront();
    await david.click('.tab >> text=Bank');
    await david.click('.bank-tabs .seg-btn >> nth=3');
    await david.waitForSelector('.savings-card', { timeout: 5000 }).catch(() => {});
    ok('savingsTotal', await david.textContent('.savings-total').catch(() => null));
    await david.click('.savings-card >> text=Update balance');
    await david.click('.savings-sheet .chip >> text=Joint');
    await david.fill('.savings-sheet .amount-input', '11100');
    await david.click('.savings-sheet .btn.primary');
    await david.waitForTimeout(600);
    ok('savingsAfter', await david.textContent('.savings-total').catch(() => null));
    ok('savingsChange', await david.textContent('.savings-change').catch(() => null));
    // Aislinn's phone gets the same total
    await aislinn.bringToFront();
    await aislinn.waitForTimeout(800);
    await aislinn.click('.tab >> text=Bank');
    await aislinn.click('.bank-tabs .seg-btn >> nth=3');
    ok('savingsPartner', await aislinn.textContent('.savings-total').catch(() => null));
    // a savings goal (the Goals tab keeps a list now; Aislinn's phone gets it too)
    await david.bringToFront();
    await david.click('.section-title >> text=New goal');
    await david.fill('.goal-sheet input[data-autofocus]', 'Honeymoon');
    await david.fill('.goal-sheet input[inputmode="decimal"]', '30000');
    await david.click('.goal-sheet .btn.primary');
    await david.waitForTimeout(500);
    const bar = await david.textContent('.goal-card:has-text("Honeymoon")').catch(() => '');
    await aislinn.bringToFront();
    await aislinn.waitForTimeout(800);
    const seen = await aislinn.textContent('.goal-card:has-text("Honeymoon")').catch(() => '');
    ok('goalBar', bar.includes('Honeymoon') && bar.includes('$30,000') && seen.includes('$30,000'));
    await david.bringToFront();
    await david.locator('.savings-card').screenshot({ path: SHOTS + '/f-savings.png' });
  }

  console.log(JSON.stringify({ results, errors }, null, 1));
  await browser.close();
  const pass =
    (!want('places') || (results.seededPlaces === 5 && results.placesAfterAdd === 6 && results.placePins === 6 && results.composerPlace === 'Climbing gym')) &&
    (!want('gifts') || (results.giftLine && results.giftOverlay && results.giftVoucher && results.giftRedeemed)) &&
    (!want('savings') || (results.savingsTotal === '$21,050' && results.savingsAfter === '$21,550' && results.savingsPartner === '$21,550' && results.goalBar)) &&
    errors.length === 0;
  process.exit(pass ? 0 : 1);
})();
