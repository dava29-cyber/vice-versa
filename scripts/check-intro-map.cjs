// The map (the heaviest start-up work) must wait until the intro has finished, so the intro
// doesn't stutter on slower phones; it must still appear right after.
// Usage: start `npx vite --port 5173`, then `node scripts/check-intro-map.cjs`
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/';
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 })).newPage();
  await p.goto(BASE + '?demo&intro');
  await p.waitForSelector('.intro');
  await p.waitForTimeout(2500);
  const duringIntro = await p.evaluate(() => !!document.querySelector('.intro') && !!document.querySelector('.maplibregl-canvas'));
  await p.waitForSelector('.intro', { state: 'detached', timeout: 15000 });
  const mapAfter = await p.waitForSelector('.maplibregl-canvas', { timeout: 15000 }).then(() => true).catch(() => false);
  console.log(JSON.stringify({ mapDuringIntro: duringIntro, mapAfter }));
  await b.close();
  process.exit(!duringIntro && mapAfter ? 0 : 1);
})();
