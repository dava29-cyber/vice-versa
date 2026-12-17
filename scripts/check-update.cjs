// Checks that an open app switches to a newly built version when it comes back to the screen,
// but never in the middle of something: a half-typed mission survives, and the update lands
// as soon as the person is done.
// Run with `npx vite preview --port 4173` serving a fresh build (another port: BASE_URL='http://localhost:PORT/').
const { chromium, devices } = require('playwright');
const { execSync } = require('child_process');
const BASE = process.env.BASE_URL || 'http://localhost:4173/';
const TITLE = 'input[placeholder="e.g. Operation Breakfast"]';
const src = (p) => p.evaluate(() => document.querySelector('script[type=module]')?.getAttribute('src'));
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
  const p = await ctx.newPage();
  await p.goto(BASE + '?demo');
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
  await p.reload(); // now controlled, like a phone that has opened the app before
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
  await p.waitForSelector('.tabbar');
  if (await p.$('.recap')) await p.click('.recap .btn.primary');
  const before = await src(p);

  // the person is halfway through writing a mission
  await p.click('.tab-plus');
  await p.fill(TITLE, 'Half-typed mission');

  execSync('npm run build', { cwd: __dirname + '/..', stdio: 'ignore' }); // a new version is deployed
  let reloaded = false;
  p.on('framenavigated', (f) => { if (f === p.mainFrame()) reloaded = true; });
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // the app comes back to the screen
  await p.waitForTimeout(7000);
  const draft = reloaded ? null : await p.$eval(TITLE, (e) => e.value).catch(() => null);
  const keptDraft = !reloaded && draft === 'Half-typed mission';

  // the person closes the composer: now the update may land
  if (!reloaded) await p.click('.composer [aria-label="Close"]').catch(() => {});
  await p.waitForTimeout(7000);
  await p.waitForSelector('.tabbar', { timeout: 15000 }).catch(() => {});
  const after = await src(p);
  console.log(JSON.stringify({ before, after, keptDraft, reloaded }));
  await browser.close();
  process.exit(keptDraft && reloaded && before !== after ? 0 : 1);
})();
