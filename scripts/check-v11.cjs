// v1.1 in the demo: in-app confirmations, a reason when sending proof back, changing bank entries and balances.
const { chromium } = require('playwright');
const out = require('os').tmpdir() + '/';
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  let nativeDialogs = 0;
  p.on('dialog', (d) => { nativeDialogs++; void d.dismiss(); });
  await p.goto(BASE);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await p.goto(BASE);
  await p.waitForSelector('.tabbar', { timeout: 20000 });
  const recap = async () => { await p.waitForTimeout(800); if (await p.$('.recap')) await p.click('.recap .btn.primary'); };
  await recap();

  // ── proof sent back with a reason ──
  await p.click('.tabbar >> text=Jobs');
  await p.click('text=Flower Run >> visible=true');
  await p.waitForSelector('.sheet >> text=Reject');
  await p.click('.sheet >> text=Reject');
  await p.waitForSelector('.confirm');
  ok(await p.isVisible('.confirm >> text=Send the proof back?'), 'reject asks in the app, not the browser');
  await p.click('.confirm >> text=Both of us in the photo');
  await p.screenshot({ path: out + 'v11-reject.png' });
  await p.click('.confirm >> text=Send back');
  await p.waitForTimeout(500);
  await p.click('.seg-btn:has-text("Sent")').catch(() => p.click('text=/^Sent/'));
  await p.click('text=Flower Run >> visible=true');
  await p.waitForSelector('.sent-back', { timeout: 5000 }).catch(() => {});
  ok(await p.isVisible('.sent-back >> text=Both of us in the photo'), 'the sender sees the reason on the mission');
  await p.keyboard.press('Escape');
  // the player who has to try again
  await p.click('.tabbar >> text=Map');
  await p.click('.demo-tag');
  await recap();
  await p.click('.tabbar >> text=Jobs');
  await p.click('text=Flower Run >> visible=true');
  await p.waitForSelector('.sent-back', { timeout: 5000 }).catch(() => {});
  ok(await p.isVisible('.sent-back >> text=Both of us in the photo'), 'the partner sees the reason');
  ok(await p.isVisible('.sheet >> text=Last proof'), 'the earlier photo is labelled as the last proof');
  await p.screenshot({ path: out + 'v11-sent-back.png' });
  await p.keyboard.press('Escape');

  // cancel really cancels: turning down a mission and backing out changes nothing
  // ── bank: change an entry ──
  await p.click('.tabbar >> text=Bank');
  await p.click('text=I spent');
  await p.fill('.amount-input', '42');
  await p.fill('.sheet input[placeholder^="e.g. Dinner"]', 'Test lunch');
  await p.click('.sheet >> text=/^Log/');
  await p.waitForSelector('.entry-row >> text=Test lunch');
  await p.click('.entry-row >> text=Test lunch');
  await p.waitForSelector('.sheet >> text=Save changes');
  ok((await p.inputValue('.amount-input')) === '42', 'the entry opens with its amount');
  await p.fill('.amount-input', '24.5');
  await p.click('.sheet >> text=Save changes');
  await p.waitForTimeout(400);
  const row = await p.textContent('.entry-row:has-text("Test lunch")');
  ok(/\$24\.50/.test(row), 'the changed amount is saved: ' + row.replace(/\s+/g, ' ').trim());
  // delete through the sheet, backing out first
  await p.click('.entry-row >> text=Test lunch');
  await p.click('.sheet >> text=Delete');
  await p.waitForSelector('.confirm');
  await p.click('.confirm >> text=Cancel');
  ok(await p.isVisible('.sheet >> text=Save changes') && !(await p.isVisible('.confirm')), 'Cancel keeps the entry and the sheet');
  await p.click('.sheet >> text=Delete');
  await p.click('.confirm >> button:has-text("Delete")');
  await p.waitForTimeout(400);
  ok(!(await p.isVisible('.entry-row >> text=Test lunch')), 'the entry is deleted after confirming');

  // ── savings: change a balance update ──
  await p.click('.bank-tabs .seg-btn >> nth=3');
  await p.click('text=Balance updates');
  const mine = p.locator('.savings-history .entry-row:not([disabled])').first();
  await mine.click();
  await p.waitForSelector('.sheet >> text=Save changes');
  ok(await p.isVisible('.sheet >> text=/^Change .* update$/'), 'a balance update opens for changing');
  ok(!(await p.isVisible('.sheet .chips >> text=Joint')), 'the account cannot be switched');
  await p.fill('.amount-input', '12345');
  await p.click('.sheet >> text=Save changes');
  await p.waitForTimeout(400);
  ok(await p.isVisible('.savings-history >> text=$12,345'), 'the changed balance shows in the history');

  ok(nativeDialogs === 0, 'no browser dialogs (' + nativeDialogs + ')');
  ok(errs.length === 0, 'no page errors ' + (errs.length ? errs.join(' | ') : ''));
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
