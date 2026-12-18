// The closed beta's screens: an invite code at sign-up (filled from a partner's link), "Forgot password?",
// and in Settings the couple's rule, leaving the couple and feedback.
// Usage: BASE_URL=<dev server started with a dummy Supabase URL and key, like check-offline-boot> DEMO_URL=<…/?demo> node scripts/check-beta.cjs
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5174/';
const DEMO = process.env.DEMO_URL || 'http://localhost:4175/?demo';
const SHOTS = process.env.SHOTS || '/tmp/vv-shots';
let bad = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) bad++; };
(async () => {
  require('node:fs').mkdirSync(SHOTS, { recursive: true });
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: 1 });
  await ctx.addInitScript(() => { if (!localStorage.getItem('vv-intro-seen')) { localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); } });
  const p = await ctx.newPage();
  const errors = [];
  p.on('pageerror', (e) => errors.push(String(e)));
  // no real backend: sign-in calls fail, which is all this check needs
  await p.route(/supabase\.co\//, (r) => r.fulfill({ status: 200, contentType: 'application/json', body: '{}' }));
  await p.goto(BASE + '?join=abcd2345');
  await p.waitForSelector('#su-invite', { timeout: 15000 });
  ok(await p.inputValue('#su-invite') === 'ABCD2345', 'a partner\'s link fills the invite code');
  ok(await p.isVisible('text=VICE VERSA is in a closed beta'), 'and says why it is asked');
  ok(await p.evaluate(() => localStorage.getItem('vv-invite')) === 'ABCD2345', 'the code is kept for after sign-up');
  await p.screenshot({ path: `${SHOTS}/beta-signup.png` });
  await p.click('.seg-btn >> text=Sign in');
  ok(await p.locator('#su-invite').count() === 0, 'signing in asks no code');
  await p.click('text=Forgot password?');
  ok(await p.isVisible('text=Reset your password'), 'forgot password opens the reset form');
  ok(await p.isDisabled('.forgot-form .btn.primary'), 'no email, no link');
  await p.fill('#forgot-email', 'someone@example.com');
  ok(!(await p.isDisabled('.forgot-form .btn.primary')), 'an email: the link can be sent');
  await p.screenshot({ path: `${SHOTS}/beta-forgot.png` });
  await p.click('text=Back to sign in');
  ok(await p.isVisible('#su-pass'), 'and back');

  // Settings, in the demo
  const d = await ctx.newPage();
  d.on('pageerror', (e) => errors.push(String(e)));
  await d.goto(DEMO);
  await d.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); });
  const settings = async () => {
    await d.goto(DEMO + '&tab=phone&lang=en');
    const r = d.locator('.recap .btn.primary');
    if (await r.isVisible({ timeout: 2500 }).catch(() => false)) await r.click();
    await d.click('.phone-gear');
    await d.waitForSelector('.settings');
  };
  await settings();
  ok((await d.textContent('.rule-row')).includes('What we shared stays with the one who stays'), 'the couple\'s rule shows in Settings');
  await d.click('.rule-row');
  await d.waitForSelector('.rule-picker');
  ok(await d.locator('.rule-picker [data-rule]').count() === 2, 'two rules to choose from');
  ok(await d.getAttribute('.rule-picker [data-rule="stays"]', 'aria-checked') === 'true', 'the current one is picked');
  await d.screenshot({ path: `${SHOTS}/beta-rule.png` });
  await d.click('.rule-picker [data-rule="leaves"]');
  await d.waitForTimeout(400);
  ok(await d.getAttribute('.rule-picker [data-rule="leaves"]', 'aria-checked') === 'true', 'the demo partner agrees at once');
  await settings();
  await d.click('.leave-couple-row');
  await d.waitForSelector('.leave-couple');
  ok(await d.isVisible('text=Everything you added leaves with you'), 'leaving explains what the new rule does');
  ok(await d.isDisabled('.leave-couple-ok'), 'the demo cannot leave');
  await d.screenshot({ path: `${SHOTS}/beta-leave.png` });
  await settings();
  await d.click('.feedback-row');
  await d.waitForSelector('.feedback-send');
  ok(await d.isDisabled('.feedback-send'), 'empty feedback cannot be sent');
  await d.fill('#feedback-text', 'Love the map');
  await d.click('.feedback-send');
  await d.waitForSelector('text=Thanks! We read every message.', { timeout: 5000 }).catch(() => {});
  ok(await d.isVisible('text=Thanks! We read every message.'), 'sent, with thanks');
  ok(errors.length === 0, 'no page errors ' + JSON.stringify(errors));
  await b.close();
  console.log(bad ? `${bad} FAILED` : 'ALL OK');
  process.exit(bad ? 1 : 0);
})();
