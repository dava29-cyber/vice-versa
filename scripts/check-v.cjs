// V, the optional AI companion, in the demo (replies are a labelled imitation; no AI, nothing sent anywhere).
// Two partners on their own phones (two pages that share the demo storage): the contact in the phone, the first
// meeting, the optional look (skip and custom), a personal talk (imitation label, Stop, Another version, the
// reminder card), the partner never seeing it, the shared talk opening only after both agree, @V, switching V off
// there, deleting history, settings, Russian, day theme, a narrow phone. SHOTS=dir saves screenshots.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };
const shot = (p, name) => (process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null);

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], ...(process.env.SHOTS ? { deviceScaleFactor: 2 } : {}) });
  const errs = [];
  const skipRecap = async (p) => { const r = p.locator('.recap .btn.primary'); if (await r.isVisible({ timeout: 2500 }).catch(() => false)) await r.click(); };
  const go = async (p, q) => { await p.goto(BASE + (q ? '&' + q : '')); await skipRecap(p); };
  const open = async (who, q) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(who + ': ' + e.message));
    p.on('console', (m) => { if (m.type() === 'error') errs.push(who + ' console: ' + m.text()); });
    if (who === 'A') await p.addInitScript(() => sessionStorage.setItem('vv-demo-player', 'demo-aislinn'));
    await go(p, q); return p;
  };
  const vdb = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('vv-v-demo') ?? '{}'));
  const openV = async (p) => { await p.click('.phone-v'); await p.waitForSelector('.v-app'); };

  const D = await open('D');
  await D.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); });
  await go(D, 'tab=phone');
  await D.waitForSelector('.phone-v', { timeout: 20000 });
  ok((await D.locator('.phone-v').innerText()).includes('Off until you turn it on'), 'V is a contact in the phone, off at first');
  ok(await D.locator('.tabbar').innerText().then((s) => !/\bV\b/.test(s)), 'V is not in the bottom bar');

  // ── first meeting ──
  await openV(D);
  await D.waitForSelector('.v-intro');
  const intro = await D.locator('.v-intro').innerText();
  ok(/What V sees/.test(intro) && /couple chat/.test(intro) && /imitation/.test(intro) && /No hidden memory/.test(intro), 'the first meeting says what V sees, where words go (demo: nowhere) and about memory');
  await D.waitForTimeout(600); // the screen fades in
  await shot(D, 'v-01-intro');
  await D.click('.v-intro-foot .btn.ghost');
  await D.waitForSelector('.v-app', { state: 'detached' });
  ok(!(await vdb(D)).settings?.['demo-david']?.enabled, '"Not now" leaves V off');

  await openV(D);
  await D.click('.v-intro-foot .btn.primary');
  await D.waitForSelector('.v-look');
  await shot(D, 'v-02-look');
  ok(await D.locator('.v-preset').count() === 7, 'seven presets to start from');
  // build a custom one: a preset, then change parts, then a name
  await D.click('.v-preset >> nth=2');
  await D.click('.v-chips[aria-label="Hair"] .v-chip >> text=Curly');
  await D.click('.v-swatches[aria-label="Neon"] .v-swatch >> nth=1');
  await D.fill('#v-name', 'Nova');
  await D.click('.seg-btn:has-text("Female")');
  const before = await D.locator('.v-look-bust').getAttribute('src');
  await D.click('.v-dice');
  ok(before !== await D.locator('.v-look-bust').getAttribute('src'), 'Surprise me changes the look');
  await D.click('.v-chips[aria-label="Hair"] .v-chip >> text=Curly');
  await shot(D, 'v-03-look-custom');
  await D.click('.v-look-foot .btn.primary');
  await D.waitForSelector('.v-home');
  const saved = (await vdb(D)).settings['demo-david'];
  ok(saved.enabled && saved.consent_at && saved.look.name === 'Nova' && saved.look.hair === 4, 'V on, consent noted, the custom look saved');
  ok((await D.locator('.v-home').innerText()).includes('V can’t see it'), 'the couple chat is listed as locked: V can’t see it');
  await shot(D, 'v-04-home');

  // ── a personal talk ──
  await D.click('.v-home .row-item:has-text("New conversation") >> nth=0');
  await D.waitForSelector('.v-thread');
  ok(await D.locator('.v-starter').count() === 4, 'gentle starters in an empty talk');
  await shot(D, 'v-05-empty');
  await D.click('.v-starter >> nth=0');
  ok((await D.locator('.v-composer textarea').inputValue()).includes('$50'), 'a starter fills the field, it does not send');
  await D.click('.v-composer .chat-send');
  await D.waitForSelector('.v-row[data-streaming="true"]');
  ok(await D.locator('.v-stop').isVisible(), 'while V writes: Stop instead of Send');
  ok(/thinking/i.test(await D.locator('.v-head .chat-status').innerText()), '"Nova is thinking…" in the header');
  await D.waitForSelector('.v-row[data-role="v"]:not([data-streaming]) .v-imitation', { timeout: 10000 });
  const line = await D.locator('.v-row[data-role="v"] .bubble-text').last().innerText();
  ok(/imitation, not AI/.test(line), 'the demo reply says it is an imitation, not AI');
  ok(await D.locator('.v-imitation').count() === 1, 'and is badged "Imitation"');
  await shot(D, 'v-06-reply');
  // another version replaces it
  await D.click('.v-again');
  await D.waitForSelector('.v-row[data-role="v"]:not([data-streaming]) .v-imitation', { timeout: 10000 });
  await D.waitForTimeout(300);
  ok(await D.locator('.v-row[data-role="v"]').count() === 1, 'Another version replaces the last answer');
  // stop
  await D.fill('.v-composer textarea', 'Help me plan a surprise date');
  await D.click('.v-composer .chat-send');
  await D.waitForSelector('.v-row[data-streaming="true"] .bubble-text', { timeout: 5000 });
  await D.click('.v-stop');
  await D.waitForSelector('.v-row[data-role="v"] .bubble-meta:has-text("Stopped")', { timeout: 5000 });
  ok(true, 'Stop keeps the part written so far, marked Stopped');
  // a reminder card
  await D.fill('.v-composer textarea', 'Remind me tomorrow to book a table');
  await D.click('.v-composer .chat-send');
  await D.waitForSelector('.v-card[data-state="proposed"]', { timeout: 10000 });
  await shot(D, 'v-07-card');
  ok(((await vdb(D)).reminders ?? []).length === 0, 'nothing is set before I confirm');
  await D.click('.v-card .btn.primary');
  await D.waitForSelector('.v-card[data-state="set"]');
  ok(((await vdb(D)).reminders ?? []).length === 1, 'confirming sets one reminder');
  const secret = 'SECRET ring on Friday';
  await D.fill('.v-composer textarea', secret);
  await D.click('.v-composer .chat-send');
  await D.waitForSelector('.v-composer .chat-send', { timeout: 10000 });

  // ── Aislinn's phone: none of David's talk exists for her ──
  const A = await open('A', 'tab=phone');
  await A.waitForSelector('.phone-v', { timeout: 20000 });
  await openV(A);
  await A.waitForSelector('.v-intro');
  await A.click('.v-intro-foot .btn.primary');
  await A.waitForSelector('.v-look');
  await A.click('.v-look-foot .btn.ghost'); // Skip: keeps the default, Mike
  await A.waitForSelector('.v-home');
  ok((await vdb(A)).settings['demo-aislinn'].look.preset === 'mike', 'Skip keeps the default, Mike');
  const aHome = await A.locator('.v-home').innerText();
  ok(!aHome.includes('$50') && !aHome.includes('SECRET'), "the partner's list shows none of David's talks");
  await A.click('.v-home .row-item:has-text("New conversation") >> nth=0');
  await A.waitForSelector('.v-thread');
  ok(!(await A.locator('.v-list').innerText()).includes('SECRET'), 'nor does any of her conversations');
  await A.click('.v-head .chat-back');
  await A.waitForSelector('.v-home');

  // ── the shared talk: only after both agree ──
  ok((await A.locator('.v-home').innerText()).includes('Invite V to a shared chat'), 'the shared chat is closed until both agree');
  await A.click('.v-home .btn.primary:has-text("Agree")');
  await A.waitForSelector('.v-home :text("Waiting for David")');
  ok(true, 'after one agrees: waiting for the other');
  await D.click('.v-head .chat-back');
  await D.waitForSelector('.v-home');
  await D.waitForSelector('.v-home :text("Aislinn wants V in a shared chat")', { timeout: 5000 });
  await shot(D, 'v-08-invite');
  await D.click('.v-home .btn.primary:has-text("Agree")');
  await D.waitForSelector('.v-home :text("You, Aislinn and V")');
  await D.click('.v-home .row-item:has-text("You, Aislinn and V")');
  await D.waitForSelector('.v-thread .v-shared-note');
  ok(await D.locator('.v-callv').isVisible(), 'the shared composer has a V button');
  // partners talk without V
  await D.fill('.v-composer textarea', 'Pizza tonight?');
  await D.click('.v-composer .chat-send');
  await D.waitForTimeout(900);
  ok(await D.locator('.v-row[data-role="v"]').count() === 0, 'a plain message in the shared talk gets no answer from V');
  await D.fill('.v-composer textarea', '@V ideas for Saturday?');
  ok(await D.locator('.v-callv.on').isVisible(), 'typing @V lights up the V button');
  await D.click('.v-composer .chat-send');
  await D.waitForSelector('.v-row[data-role="v"]:not([data-streaming]) .v-imitation', { timeout: 10000 });
  ok(true, 'called with @V, V answers');
  ok(!(await D.locator('.v-list').innerText()).includes('SECRET'), 'nothing from the personal talk appears in the shared one');
  await shot(D, 'v-09-shared');
  // Aislinn sees the shared talk, live
  await A.click('.v-home .row-item:has-text("You, David and V")');
  await A.waitForSelector('.v-thread');
  await A.waitForSelector('.v-list :text("Pizza tonight?")', { timeout: 5000 });
  ok(/david/i.test(await A.locator('.v-speaker').first().innerText()), 'the partner sees who said what');
  // Aislinn switches V off: no more @V
  await A.click('.v-head [aria-label="More"]');
  await A.click('.sheet-body .row-item:has-text("V settings")');
  await A.waitForSelector('.v-settings');
  await A.click('.v-settings [role="switch"][aria-label="V in our shared chat"]');
  await A.waitForTimeout(400);
  ok(!(await vdb(A)).agreed.includes('demo-aislinn'), 'either partner can switch V off in the shared chat');
  await D.fill('.v-composer textarea', '@V and Sunday?');
  await D.waitForTimeout(400);
  ok(await D.locator('.v-callv').isDisabled(), 'then the V button is off for both');
  await D.click('.v-composer .chat-send');
  await D.waitForSelector('.v-error', { timeout: 5000 });
  ok((await D.locator('.v-error').innerText()).includes('V is off in this chat'), 'and @V explains V is off here');
  await shot(D, 'v-10-off');

  // ── delete history, settings, delete all ──
  await D.click('.v-head .chat-back');
  await D.click('.v-home .row-item:has-text("$50")');
  await D.waitForSelector('.v-thread');
  await D.click('.v-head [aria-label="More"]');
  await D.click('.sheet-body .row-item:has-text("Delete history")');
  await D.click('.confirm .btn.bad, .confirm .btn.primary, [role="alertdialog"] .btn.bad');
  await D.waitForSelector('.v-home');
  ok(!((await vdb(D)).messages ?? []).some((m) => m.body === secret), 'Delete history removes the talk for good');
  await D.click('.v-head [aria-label="V settings"]');
  await D.waitForSelector('.v-settings');
  await shot(D, 'v-11-settings');
  ok((await D.locator('.v-settings').innerText()).includes('book a table'), 'the confirmed reminder is listed in settings');
  await D.click('.v-settings .seg-btn:has-text("7 days")');
  await D.waitForTimeout(300);
  ok((await vdb(D)).settings['demo-david'].history_days === 7, 'history length is a choice');

  // ── Russian, day theme, narrow phone ──
  await D.evaluate(() => { localStorage.setItem('vv-lang', 'ru'); localStorage.setItem('vv-lang-pending', '1'); localStorage.setItem('vv-theme', 'light'); });
  await D.setViewportSize({ width: 320, height: 640 });
  await go(D, 'tab=phone');
  await D.waitForSelector('.phone-v', { timeout: 20000 });
  await openV(D);
  await D.waitForSelector('.v-home');
  ok(/только ты и v/i.test(await D.locator('.v-home').innerText()), 'Russian');
  ok(await D.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1), 'no sideways scroll at 320 px');
  await D.waitForTimeout(500); // the screen slides in
  await shot(D, 'v-12-ru-day');
  await D.click('.v-home .row-item:has-text("Ты, Aislinn и V")').catch(() => {});

  await D.click('.v-head [aria-label="Настройки V"]');
  await D.waitForSelector('.v-settings');
  await D.click('.v-settings .row-item:has-text("Удалить все мои данные V")');
  await D.click('.confirm .btn.bad, .confirm .btn.primary, [role="alertdialog"] .btn.bad');
  await D.waitForSelector('.v-app', { state: 'detached' });
  const after = await vdb(D);
  ok(!after.settings['demo-david'] && !(after.reminders ?? []).some((r) => r.user_id === 'demo-david') && !after.threads.some((t) => t.owner === 'demo-david'), 'Delete all removes my talks, reminders and settings');
  ok(after.threads.some((t) => t.kind === 'shared'), 'the shared talk stays for the partner');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(failed ? `\n${failed} FAILED` : '\nALL V CHECKS PASSED');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
