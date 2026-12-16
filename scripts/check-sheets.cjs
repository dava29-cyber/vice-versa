// Bottom sheets must open fully on screen even when the screen behind them is scrolled.
// Usage: start `npx vite --port 5173`, then `node scripts/check-sheets.cjs`
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/';

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone SE'], deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  p.on('dialog', (d) => d.accept());
  await p.goto(BASE + '?demo');
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(2200);
  if (await p.$('.recap')) await p.click('.recap .btn.primary');
  await p.click('.tab >> text=Bank');
  await p.click('.bank-tabs .seg-btn >> nth=3');
  await p.waitForTimeout(400);
  await p.evaluate(() => { const s = document.querySelector('.screen'); s.scrollTop = s.scrollHeight; });
  await p.waitForTimeout(200);
  await p.click('text=Update balance');
  await p.waitForSelector('.sheet');
  await p.waitForTimeout(800);
  const vh = await p.evaluate(() => innerHeight);
  const box = await (await p.$('.sheet')).boundingBox();
  const inView = box && box.y >= 0 && box.y + box.height <= vh + 1;
  console.log(JSON.stringify({ vh, sheetTop: box && Math.round(box.y), sheetBottom: box && Math.round(box.y + box.height) }));
  await browser.close();
  if (!inView) { console.log('FAIL: sheet is not inside the viewport'); process.exit(1); }
  console.log('PASS');
})();
