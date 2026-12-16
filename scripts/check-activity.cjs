// The activity feed and date invitations, in the demo, with both partners on their own phone (two pages that sync):
// the bell and its count, the feed line, read marks, three edits as one line, a deleted plan, a date invitation
// answered no with a note (sad face on both phones, once) and yes (happy face), the settings, a narrow phone, Russian.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
const DB = 'vv-demo-db-v3';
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
    if (who === 'A') await p.addInitScript(() => sessionStorage.setItem('vv-demo-player', 'demo-aislinn'));
    await go(p, q); return p;
  };
  const db = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
  const feedOf = async (p, who) => ((await db(p)).activity ?? []).filter((a) => a.recipient === who);
  const badge = async (p) => (await p.locator('.bell:visible .bell-badge').isVisible().catch(() => false)) ? (await p.locator('.bell:visible .bell-badge').innerText()) : '';
  const addPlan = async (p, title, invite) => {
    await p.click('.cal-day-head .btn.primary');
    await p.fill('.event-sheet input[data-autofocus]', title);
    if (invite) await p.click('.invite-toggle');
    await p.click('.event-sheet .btn.primary.block');
    await p.waitForTimeout(500);
  };
  const openPlan = async (p, title) => { await p.click(`.cal-row:has-text("${title}")`); await p.waitForSelector('.event-sheet'); };
  const closeSheet = async (p) => { await p.keyboard.press('Escape'); await p.waitForTimeout(400); };

  const D = await open('D');
  await D.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); });
  await go(D, 'calendar');
  await D.waitForSelector('.calendar', { timeout: 20000 });
  const A = await open('A', 'calendar');
  await A.waitForSelector('.calendar', { timeout: 20000 });
  const before = (await feedOf(D, 'demo-aislinn')).length;
  ok(await A.locator('.bell:visible').count() === 1, 'the bell is in the Jobs header');

  // ── an invitation: David asks Aislinn out today ──
  await D.bringToFront();
  await D.click('.cal-day-head .btn.primary');
  ok(/Invite Aislinn/.test(await D.locator('.invite-toggle').innerText()), 'a new plan offers to invite the partner');
  await closeSheet(D);
  await addPlan(D, 'Rooftop drinks', true);
  let ev = (await db(D)).events.find((e) => e.title === 'Rooftop drinks');
  ok(ev && ev.invitee === 'demo-aislinn' && ev.invite === 'pending', 'the plan is saved as an invitation, waiting');
  const rowText = await D.locator('.cal-row:has-text("Rooftop drinks")').innerText(); ok(/Waiting for Aislinn/i.test(rowText), rowText + ' — '+ 'David’s calendar says it is waiting for Aislinn');
  let line = (await feedOf(D, 'demo-aislinn')).find((a) => a.kind === 'date.invited' && a.ref_id === ev.id);
  ok(line && line.level === 'important' && !line.read_at, 'Aislinn gets one important, unread feed line');
  ok(!(await feedOf(D, 'demo-david')).some((a) => a.ref_id === ev.id), 'David gets no line about his own plan');

  await A.bringToFront();
  await A.waitForTimeout(800);
  ok(Number(await badge(A)) >= 1, `Aislinn’s bell shows a count (${await badge(A)})`);
  await A.click('.bell:visible');
  await A.waitForSelector('.activity');
  const row = A.locator('.act-row[data-kind="date.invited"]').first();
  ok(/David asks you on a date: “Rooftop drinks”/.test(await row.innerText()), 'the feed line reads like a person wrote it');
  ok(await row.getAttribute('data-unread') === 'true', '…and is marked new');
  await shot(A, 'act-01-feed');
  await A.waitForTimeout(1800);
  ok((await feedOf(A, 'demo-aislinn')).find((a) => a.ref_id === ev.id && a.kind === 'date.invited').read_at, 'opening the feed marks the new lines read');
  ok(await badge(A) === '', '…and the bell count goes away');

  // no, with a note: a sad face on both phones, once
  await row.locator('.invite-no').click();
  await A.fill('.invite-why', 'Work runs late');
  await A.click('.invite-send');
  await A.waitForSelector('.mood[data-mood="sad"]', { timeout: 3000 });
  ok(true, 'answering no shows the sad face to Aislinn');
  await shot(A, 'act-02-sad');
  ev = (await db(A)).events.find((e) => e.id === ev.id);
  ok(ev.invite === 'no' && ev.invite_note === 'Work runs late' && ev.answered_at, 'the answer and the note are saved');
  const dm = await D.locator('.mood[data-mood="sad"]').innerText({ timeout: 4000 }).catch(() => '');
  await A.waitForSelector('.mood', { state: 'detached', timeout: 3000 });
  const rt = await row.innerText();
  ok(/You said no/i.test(rt) && await row.locator('.invite-yes').count() === 0, 'the feed line now shows the answer instead of the buttons — ' + rt.replace(/\n/g, ' / '));

  ok(/Aislinn can’t make it/i.test(dm) && /Work runs late/i.test(dm), 'David sees the sad face with her note');
  await shot(D, 'act-03-sad-asker');
  await D.reload(); await skipRecap(D); await D.waitForSelector('.calendar');
  await D.waitForTimeout(1200);
  ok(await D.locator('.mood').count() === 0, '…only once (not again after a reload)');
  ok((await feedOf(D, 'demo-david')).some((a) => a.kind === 'date.no' && a.ref_id === ev.id), 'David’s feed has her answer');
  await openPlan(D, 'Rooftop drinks');
  ok(await D.locator('.invite-yes, .invite-no').count() === 0, 'the one who asked gets no Yes/No buttons');
  const box = await D.locator('.invite-box').innerText();
  ok(/Aislinn can’t make it/i.test(box) && /Work runs late/.test(box), 'the plan shows her answer and note — ' + box.replace(/\n/g, ' / '));
  await closeSheet(D);

  // yes, from the calendar: a happy face
  await addPlan(D, 'Brunch at Jack’s', true);
  ev = (await db(D)).events.find((e) => e.title === 'Brunch at Jack’s');
  await openPlan(D, 'Brunch at Jack’s');
  ok(await D.locator('.invite-cancel').isVisible(), 'while it waits, David can take the invitation back');
  await closeSheet(D);
  await A.bringToFront();
  await A.keyboard.press('Escape');
  await A.waitForTimeout(800);
  await openPlan(A, 'Brunch at Jack’s');
  ok(/A date invitation from David/.test(await A.locator('.invite-box').innerText()), 'Aislinn can answer from the calendar too');
  await A.click('.invite-box .invite-yes');
  await A.waitForSelector('.mood[data-mood="happy"]', { timeout: 3000 });
  ok(true, 'yes shows the happy face');
  await shot(A, 'act-04-happy');
  ok(/Aislinn is in/i.test(await D.locator('.mood[data-mood="happy"]').innerText({ timeout: 4000 }).catch(() => '')), 'David sees the happy face: Aislinn is in');
  await A.waitForSelector('.mood', { state: 'detached', timeout: 3500 });
  await closeSheet(A);
  await D.bringToFront();
  await D.waitForSelector('.mood', { state: 'detached', timeout: 3500 }).catch(() => {});

  // ── three edits make one line ×3 ──
  for (const n of ['Window table', 'Window table, 11am', 'Window table, 11:30']) {
    await openPlan(D, 'Brunch at Jack’s');
    await D.fill('.event-sheet textarea', n);
    await D.click('.event-sheet .btn.primary.block');
    await D.waitForTimeout(400);
  }
  const edits = (await feedOf(D, 'demo-aislinn')).filter((a) => a.ref_id === ev.id && a.kind === 'plan.edited');
  ok(edits.length === 1 && edits[0].count === 3, `three edits make one line (${edits.length} line, ×${edits[0]?.count})`);
  await A.bringToFront();
  await A.click('.bell:visible');
  await A.waitForSelector('.activity');
  ok(/×3/.test(await A.locator('.act-row[data-kind="plan.edited"]').first().innerText()), 'the feed says ×3');
  await A.keyboard.press('Escape');

  // ── a deleted plan: its line stays, a tap says it is gone ──
  await D.bringToFront();
  await openPlan(D, 'Brunch at Jack’s');
  await D.click('.event-sheet .btn.ghost[aria-label="Delete"]');
  await D.click('.confirm-actions .btn:not(.ghost)');
  await D.waitForTimeout(600);
  ok(!(await db(D)).events.some((e) => e.id === ev.id), 'the plan is deleted');
  await A.bringToFront();
  await A.waitForTimeout(600);
  await A.click('.bell:visible');
  await A.waitForSelector('.activity');
  await A.locator('.act-row[data-kind="plan.edited"] .act-main').first().click();
  ok(/deleted/i.test(await A.locator('.toast').last().innerText().catch(() => '')), 'tapping a line about a deleted plan says so');

  // ── settings persist ──
  await A.click('.act-settings');
  await A.waitForSelector('.notify-settings');
  await A.click('.notify-cat[data-cat="money"]');
  await A.waitForTimeout(400);
  await A.click('.preview-card[data-preview="hidden"]');
  await A.waitForTimeout(400);
  let prefs = (await db(A)).prefs?.['demo-aislinn'];
  ok(prefs && prefs.off.includes('money') && prefs.preview === 'hidden', 'settings are saved (money off, hidden preview)');
  await A.reload(); await skipRecap(A);
  await A.click('.bell:visible'); await A.click('.act-settings'); await A.waitForSelector('.notify-cat');
  ok(await A.locator('.notify-cat[data-cat="money"]').getAttribute('aria-checked') === 'false', '…and still there after a reload');
  ok(await A.locator('.preview-card[data-preview="hidden"]').evaluate((e) => e.classList.contains('on') || e.getAttribute('aria-checked') === 'true'), '…the preview choice too');
  prefs = (await db(A)).prefs ?? {};
  ok(!prefs['demo-david'], 'Aislinn’s settings are hers alone');

  // ── narrow phone and Russian ──
  const n = await b.newContext({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  const N = await n.newPage();
  N.on('pageerror', (e) => errs.push('N: ' + e.message));
  await N.addInitScript(() => { sessionStorage.setItem('vv-demo-player', 'demo-aislinn'); localStorage.setItem('vv-intro-seen', '1'); });
  const saved = await db(A);
  for (const pr of saved.profiles) if (pr.id === 'demo-aislinn') pr.locale = 'ru';
  // the month recap and other full-screen moments can arrive a little late (slow network): close them until none is left
  const clearOv = async (p) => {
    await p.waitForTimeout(1200);
    for (let i = 0; i < 8 && await p.locator('.ov').first().isVisible().catch(() => false); i++) {
      const btn = p.locator('.ov .btn.primary').first();
      if (await btn.isVisible().catch(() => false)) await btn.click().catch(() => {});
      else await p.locator('.ov').first().click({ position: { x: 10, y: 10 } }).catch(() => {});
      await p.waitForTimeout(700);
    }
  };
  await N.goto(BASE + '&lang=ru');
  await N.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [DB, saved]);
  await N.goto(BASE + '&activity&lang=ru'); await skipRecap(N);
  await N.waitForSelector('.activity', { timeout: 20000 });
  await N.waitForTimeout(1500);
  await clearOv(N);
  ok(/Уведомления/i.test(await N.locator('.activity').innerText()), 'the feed speaks Russian');
  const over = await N.evaluate(() => [...document.querySelectorAll('.activity *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className).slice(0, 5));
  ok(over.length === 0, `nothing spills off a 320 px phone ${over.join(', ')}`);
  await shot(N, 'act-05-ru-320');
  await clearOv(N); await N.click('.act-settings'); await N.waitForSelector('.notify-settings');
  const over2 = await N.evaluate(() => [...document.querySelectorAll('.notify-settings *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className).slice(0, 5));
  ok(over2.length === 0, `the settings fit too ${over2.join(', ')}`);
  await shot(N, 'act-06-settings-ru');

  ok(errs.length === 0, `no page errors ${errs.join(' | ')}`);
  console.log(failed ? `\n${failed} FAILED` : '\nALL ACTIVITY CHECKS PASSED');
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
