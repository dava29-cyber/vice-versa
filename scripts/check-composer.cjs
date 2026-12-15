// Opens the mission planner on an iPhone-sized screen and checks the difficulty row and sideways overflow.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/';
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 15 Pro'], deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.goto(BASE + '?demo');
  await p.waitForTimeout(2200);
  if (await p.$('.recap')) await p.click('.recap .btn.primary');
  await p.click('.tab-plus');
  await p.click('.cat-tile >> nth=0');
  await p.waitForTimeout(400);
  const stars = await p.$$eval('.diff-row svg', (s) => s.length);
  const overflow = await p.evaluate(() => [...document.querySelectorAll('*')].some((el) => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX !== 'hidden' && getComputedStyle(el).overflowX !== 'visible' && el.closest('.diff-row, .composer, .sheet, form, .page') ));
  const wide = await p.$eval('.diff-row', (r) => r.scrollWidth > r.clientWidth + 1 || r.getBoundingClientRect().right > window.innerWidth);
  await p.click('button[aria-label="3 stars"]');
  await p.$eval('.diff-row', (r) => r.scrollIntoView({ block: 'center' }));
  await p.screenshot({ path: process.env.SHOT || '/tmp/claude-0/s/832835537054/scratchpad/composer.png' });
  console.log(JSON.stringify({ stars, wide, overflow }));
  await browser.close();
  process.exit(stars === 5 && !wide && !overflow ? 0 : 1);
})();
