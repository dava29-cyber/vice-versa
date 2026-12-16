const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/';
require('node:fs').mkdirSync(__dirname + '/../shots', { recursive: true });
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'], deviceScaleFactor: 1 });
  const errors = [];
  const alex = await ctx.newPage();
  alex.on('pageerror', (e) => errors.push('alex: ' + e.message));
  await alex.goto(BASE);
  await alex.evaluate(() => { localStorage.clear(); });
  await alex.reload();
  const sam = await ctx.newPage();
  sam.on('pageerror', (e) => errors.push('sam: ' + e.message));
  await sam.addInitScript(() => sessionStorage.setItem('vv-demo-player', 'demo-aislinn'));
  await sam.goto(BASE);
  await alex.waitForTimeout(2200);
  // both phones open on last month's money recap first
  for (const p of [alex, sam]) { await p.bringToFront(); if (await p.$('.recap')) await p.click('.recap .btn.primary'); }
  const out = (n) => `${__dirname}/../shots/${n}.png`;

  // Alex sends a mission
  await alex.click('.tab-plus');
  await alex.click('.cat-tile >> text=Date');
  await alex.fill('input[placeholder="e.g. Operation Breakfast"]', 'Taco Tuesday');
  await alex.fill('textarea[placeholder="Set the scene. What\'s the job?"]', 'Find the best taco truck in the city.');
  await alex.fill('input[placeholder="Add an objective"]', 'Find the truck');
  await alex.press('input[placeholder="Add an objective"]', 'Enter');
  await alex.click('button[aria-label="3 stars"]');
  await alex.click('.btn.primary.block >> text=Send mission');
  await alex.waitForTimeout(800);

  // Sam's phone rings
  await sam.bringToFront();
  await sam.waitForSelector('.ov-incoming', { timeout: 5000 });
  await sam.waitForTimeout(500);
  await sam.screenshot({ path: out('10-incoming') });
  await sam.click('.call-btn.accept');
  await sam.waitForTimeout(600);
  await sam.click('.tab >> text=Jobs');
  await sam.click('.job-row >> text=Taco Tuesday');
  await sam.waitForTimeout(400);
  await sam.click('.objective >> text=Find the truck');
  // upload proof
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
  await sam.setInputFiles('.photo-input input[type=file]', { name: 'p.png', mimeType: 'image/png', buffer: png });
  await sam.waitForSelector('.photo-preview', { timeout: 5000 });
  await sam.fill('textarea[placeholder="Add a note (optional)"]', 'Al pastor. Life changing.');
  await sam.screenshot({ path: out('11-submit') });
  await sam.click('.btn.primary >> text=Submit for review');
  await sam.waitForTimeout(800);

  // Alex approves
  await alex.bringToFront();
  await alex.waitForTimeout(500);
  await alex.click('.tab >> text=Jobs');
  await alex.click('.job-row >> text=Taco Tuesday');
  await alex.waitForTimeout(300);
  await alex.click('.btn.good >> text=Approve');
  await alex.waitForTimeout(800);

  // Sam gets MISSION PASSED
  await sam.bringToFront();
  await sam.waitForSelector('.ov-cinema', { timeout: 5000 });
  await sam.waitForTimeout(2200);
  await sam.screenshot({ path: out('12-passed') });
  const xpText = await sam.textContent('.passed-rewards');
  await sam.click('.ov-cinema');
  await sam.waitForTimeout(400);
  const more = await sam.$('.ov');
  if (more) { await sam.screenshot({ path: out('13-levelup') }); await sam.click('.ov'); }

  // Sam does a daily and buys from Alex's shop
  await sam.click('.tab >> text=Stats');
  await sam.click('.daily .btn.good >> nth=0');
  await sam.waitForTimeout(500);
  await sam.click('.tab >> text=Phone');
  sam.on('dialog', (d) => d.accept());
  await sam.click('.phone-rewards');
  await sam.click('.shop-item .btn >> nth=0');
  await sam.waitForTimeout(600);
  await sam.screenshot({ path: out('14-voucher'), fullPage: true });
  const vouchers = await sam.$$eval('.voucher', (v) => v.length);

  // Secret mission shows as ? for Sam
  await alex.bringToFront();
  console.log(JSON.stringify({ xpText, vouchers, errors }, null, 1));
  await browser.close();
})();
