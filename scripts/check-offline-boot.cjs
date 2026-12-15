// Opening the app with no connection shows "No connection" right away, never the sign-in form.
// Usage: start the dev server with the real backend settings, then `node scripts/check-offline-boot.cjs`
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/';
(async () => {
  const b = await chromium.launch();
  const p = await (await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 })).newPage();
  await p.addInitScript(() => Object.defineProperty(Navigator.prototype, 'onLine', { get: () => false }));
  await p.route(/supabase\.co\//, (r) => r.abort('internetdisconnected'));
  const t0 = Date.now();
  await p.goto(BASE);
  const shown = await p.waitForSelector('text=No connection', { timeout: 15000 }).then(() => Date.now() - t0).catch(() => null);
  const signIn = !!(await p.$('text=New player'));
  console.log(JSON.stringify({ noConnectionAfterMs: shown, signIn }));
  await b.close();
  process.exit(shown !== null && shown < 3000 && !signIn ? 0 : 1);
})();
