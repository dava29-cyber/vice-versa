// If a screen ever fails to draw, the app shows a way back instead of a blank page.
// The failure is injected from outside: formatting a date (Intl, as every screen does) while drawing the Bank's Goals tab throws.
// Usage: start `npx vite --port 5173`, then `node scripts/check-crash.cjs`
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/';
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 })).newPage();
  p.on('dialog', (d) => d.accept());
  await p.goto(BASE + '?demo');
  await p.waitForSelector('.tabbar');
  if (await p.$('.recap')) await p.click('.recap .btn.primary');
  await p.evaluate(() => {
    const desc = Object.getOwnPropertyDescriptor(Intl.DateTimeFormat.prototype, 'format');
    Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', { configurable: true, get() { throw new Error('injected render failure'); } });
    window.__restore = () => { Object.defineProperty(Intl.DateTimeFormat.prototype, 'format', desc); };
  });
  await p.click('.tab >> text=Bank');
  await p.click('.bank-tabs .seg-btn >> nth=3');
  await p.waitForTimeout(800);
  const shown = await p.evaluate(() => ({ text: document.body.innerText.trim().slice(0, 200), button: !!document.querySelector('.crash-screen button') }));
  let recovered = false;
  if (shown.button) {
    await p.evaluate(() => window.__restore && window.__restore());
    await p.click('.crash-screen button');
    recovered = await p.waitForSelector('.tabbar', { timeout: 10000 }).then(() => true).catch(() => false);
  }
  console.log(JSON.stringify({ ...shown, recovered }));
  await b.close();
  process.exit(shown.button && recovered ? 0 : 1);
})();
