// The closed beta's screens: an invite code at sign-up (filled from a partner's link), "Forgot password?",
// and in Settings the couple's rule, leaving the couple and feedback.
// Usage: BASE_URL=<dev server started with https://dummy.supabase.co and a dummy key, like check-offline-boot> DEMO_URL=<…/?demo> node scripts/check-beta.cjs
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
  await ctx.addInitScript(() => { if (location.protocol === 'about:') return; if (!localStorage.getItem('vv-intro-seen')) { localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); } });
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

  // Capture only the dummy host. Never let the test send real mail.
  const auth = [];
  const user = { id: '00000000-0000-4000-8000-000000000030', email: 'test@example.com', aud: 'authenticated', user_metadata: {} };
  await p.route(/^https:\/\/(dummy|offline-test)\.supabase\.co\//, (r) => {
    const req = r.request();
    const url = new URL(req.url());
    if (url.pathname.startsWith('/auth/')) auth.push({ url, method: req.method(), body: req.postDataJSON() });
    const json = url.pathname.endsWith('/profiles') ? [{ id: user.id, name: 'Test', crew_id: null }]
      : url.pathname.endsWith('/recover') ? {} : user;
    return r.fulfill({ status: 200, json });
  });
  await p.click('.onboard-card .seg-btn:first-child');
  await p.fill('#su-name', 'Test');
  await p.fill('#su-email', user.email);
  await p.fill('#su-pass', 'mock-test-only');
  await p.fill('#su-invite', '');
  ok(await p.isDisabled('.onboard-card .btn.primary'), 'empty invite blocks registration');
  await p.fill('#su-invite', 'abcd2345');
  await p.click('.onboard-card .btn.primary');
  await p.waitForSelector('.ok-note');
  const signup = auth.find((a) => a.url.pathname.endsWith('/signup'));
  ok(signup?.body.data.invite === 'ABCD2345' && signup.url.searchParams.get('redirect_to') === new URL(BASE).origin, 'sign-up sends the invite and returns to this site');
  await p.goto(BASE + '?reset=1#error=access_denied&error_code=otp_expired');
  await p.waitForSelector('.forgot-form .err');
  ok(!await p.isVisible('#np-pass'), 'expired link offers another email, no password change');
  await p.fill('#forgot-email', user.email);
  await p.click('.forgot-form .btn.primary');
  await p.waitForSelector('.forgot-form .ok-note');
  const recovery = auth.find((a) => a.url.pathname.endsWith('/recover'));
  ok(recovery?.url.searchParams.get('redirect_to') === new URL('/?reset=1', BASE).href, 'reset email directs back to this site');
  await p.evaluate(() => localStorage.removeItem('vv-invite'));
  await p.goto('about:blank'); // opening an email is a new document, not a hash change
  await p.goto(BASE + '?reset=1#access_token=synthetic&refresh_token=synthetic&expires_in=3600&token_type=bearer&type=recovery');
  await p.waitForSelector('#np-pass', { timeout: 15000 });
  await p.fill('#np-pass', 'mock-new-password');
  await p.click('.new-password .btn.primary');
  await p.waitForSelector('#np-pass', { state: 'detached', timeout: 10000 });
  ok(auth.some((a) => a.method === 'PUT' && a.url.pathname.endsWith('/user') && a.body.password === 'mock-new-password')
    && !new URL(p.url()).searchParams.has('reset'), 'recovery updates password and clears the reset flag');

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
