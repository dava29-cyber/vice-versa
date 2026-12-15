// Checks that an open app switches to a newly built version when it comes back to the screen.
// Run with `npx vite preview --port 4173` serving a fresh build.
const { chromium } = require('playwright');
const { execSync } = require('child_process');
(async () => {
  const browser = await chromium.launch();
  const p = await browser.newPage();
  await p.goto('http://localhost:4173/?demo');
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 }).catch(() => {});
  await p.reload(); // now controlled, like a phone that has opened the app before
  await p.waitForFunction(() => navigator.serviceWorker.controller, null, { timeout: 15000 });
  const before = await p.evaluate(() => document.querySelector('script[type=module]')?.getAttribute('src'));
  execSync('npm run build', { cwd: '/home/user/vice-versa', stdio: 'ignore' }); // a new version is deployed
  let reloaded = false;
  p.on('framenavigated', (f) => { if (f === p.mainFrame()) reloaded = true; });
  await p.evaluate(() => document.dispatchEvent(new Event('visibilitychange'))); // the app comes back to the screen
  await p.waitForTimeout(6000);
  const after = await p.evaluate(() => document.querySelector('script[type=module]')?.getAttribute('src'));
  console.log(JSON.stringify({ before, after, reloaded }));
  await browser.close();
  process.exit(reloaded && before !== after ? 0 : 1);
})();
