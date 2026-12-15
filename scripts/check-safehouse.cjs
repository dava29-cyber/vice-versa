// The safehouse in the demo: open it, look around, turn it, tap things on the picture, buy,
// place, put away, decorate, and see the partner get the same room.
const { chromium } = require('playwright');
const out = require('os').tmpdir() + '/';
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };

(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true });
  const errs = [];
  p.on('pageerror', (e) => errs.push(String(e)));
  let nativeDialogs = 0;
  p.on('dialog', (d) => { nativeDialogs++; void d.dismiss(); });
  await p.goto(BASE);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await p.goto(BASE);
  await p.waitForSelector('.tabbar', { timeout: 20000 });
  await p.waitForTimeout(800);
  if (await p.$('.recap')) await p.click('.recap .btn.primary');
  const cash = async () => Number((await p.textContent('.safehouse-cash')).replace(/[^0-9]/g, ''));
  const inRoom = async (key) => p.locator(`.sr-only [data-item="${key}"]`).count();
  // a real tap on the picture, where the thing is drawn
  const tapOn = async (key) => {
    const at = await p.getAttribute(`.sr-only [data-item="${key}"]`, 'data-at');
    const [lx, ly] = at.split(',').map((v) => parseFloat(v) / 100);
    const r = await p.locator('.room-layer').boundingBox();
    await p.mouse.click(r.x + r.width * lx, r.y + r.height * ly);
    await p.waitForTimeout(350); // past the double-tap window
  };

  // ── in from the map ──
  await p.click('.safehouse-btn');
  await p.waitForSelector('.safehouse canvas.room-canvas');
  ok(await p.isVisible('.room-hint'), 'a first visit shows how to look around');
  for (const k of ['mattress', 'kitchenette', 'fridge_mini', 'tv_box', 'bulb', 'couch_thrift', 'rug_neon', 'plant_monstera'])
    ok(await inRoom(k) === 1, `the room has the ${k}`);
  const size = await p.$eval('canvas.room-canvas', (c) => [c.width, c.height]);
  ok(size[0] > 300 && size[1] > 200, `the flat is drawn (${size.join('×')})`);
  await p.screenshot({ path: out + 'safehouse-open.png' });

  // ── drag, zoom, turn ──
  const layer = () => p.$eval('.room-layer', (e) => e.style.transform + ' ' + e.style.width);
  const before = await layer();
  const box = await p.locator('.room-view').boundingBox();
  await p.mouse.move(box.x + 300, box.y + 300); await p.mouse.down();
  await p.mouse.move(box.x + 80, box.y + 340, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(900);
  ok(await layer() !== before, 'a drag moves the room');
  ok(!(await p.isVisible('.room-hint')), 'the hint goes once you have looked around');
  ok(await p.evaluate(() => localStorage.getItem('vv-safehouse-hint')) === '1', 'and stays gone');
  const w0 = parseFloat(await p.$eval('.room-layer', (e) => e.style.width));
  await p.mouse.click(box.x + 195, box.y + 300); await p.waitForTimeout(100); await p.mouse.click(box.x + 195, box.y + 300);
  await p.waitForTimeout(300);
  ok(parseFloat(await p.$eval('.room-layer', (e) => e.style.width)) > w0 * 1.4, 'a double tap zooms in');
  await p.mouse.click(box.x + 195, box.y + 300); await p.waitForTimeout(100); await p.mouse.click(box.x + 195, box.y + 300);
  await p.waitForTimeout(300);
  const atBefore = await p.getAttribute('.sr-only [data-item="tv_box"]', 'data-at');
  const t0 = Date.now();
  await p.click('[aria-label="Turn the room right"]');
  await p.waitForFunction((a) => document.querySelector('.sr-only [data-item="tv_box"]')?.getAttribute('data-at') !== a, atBefore);
  console.log(`  (turning redrew the flat in ${Date.now() - t0} ms)`);
  ok(true, 'the room turns');
  await p.screenshot({ path: out + 'safehouse-turned.png' });
  await p.click('[aria-label="Turn the room left"]');
  await p.waitForTimeout(300);
  if (await p.$('.safehouse-caption')) await p.click('.safehouse-caption [aria-label=Close]');

  // ── taps on the picture reach the right thing ──
  await tapOn('couch_thrift');
  ok(await p.isVisible('.safehouse-caption >> text=Thrift-store couch'), 'tapping the couch says what it is');
  ok(await p.isVisible('.safehouse-caption >> text=Bought by David'), 'and who bought it');
  await tapOn('calendar');
  ok(await p.isVisible('.safehouse-caption >> text=/days together|Day [0-9,]+ together/i'), 'the calendar counts the days together');
  await tapOn('trophies');
  ok(await p.isVisible('.safehouse-caption >> text=/troph/i'), 'the half wall holds the trophies');
  await tapOn('window');
  ok(await p.isVisible('.safehouse-caption >> text=/in New York/'), 'the window tells the time in New York');
  await p.click('.safehouse-caption [aria-label=Close]');

  // ── the shop ──
  const cash0 = await cash();
  await p.click('.safehouse-bottom >> text=Shop');
  await p.waitForSelector('[data-shop-item="lamp_lava"]');
  ok(await p.locator('[data-shop-item="lamp_lava"] .room-thumb img').count() === 1, 'every item has a picture');
  ok(await p.locator('[data-shop-item="arcade"] .room-lock').count() === 1, 'the arcade is locked behind a level');
  ok(await p.locator('[data-shop-item="safe_gold"] .room-lock').count() === 1, 'the gold safe is locked behind savings');
  ok(await p.isVisible('[data-shop-item="couch_thrift"] >> text=Put away'), 'what is in the room can be put away');
  await p.click('[data-shop-item="lamp_lava"] .btn');
  await p.waitForSelector('.confirm');
  ok(await p.isVisible('.confirm >> text=Buy the lava lamp?'), 'buying asks first, in the app');
  await p.screenshot({ path: out + 'safehouse-buy.png' });
  await p.click('.confirm .btn.primary');
  await p.waitForTimeout(700);
  ok(await inRoom('lamp_lava') === 1, 'the lava lamp is in the room');
  ok(await inRoom('bulb') === 0, 'and the bulb made way for it');
  ok(await cash() === cash0 - 300, `it cost $300 of mission cash (${cash0} → ${await cash()})`);
  ok(await p.isDisabled('[data-shop-item="bed_queen"] .btn'), 'a bed for more than is left cannot be bought');
  await p.click('[data-shop-item="lamp_lava"] >> text=Put away');
  await p.waitForTimeout(500);
  ok(await inRoom('bulb') === 1, 'putting it away brings the bulb back');
  await p.click('[data-shop-item="lamp_lava"] >> text=Place');
  await p.waitForTimeout(500);
  ok(await inRoom('lamp_lava') === 1, 'and it goes back in for free');
  ok(await cash() === cash0 - 300, 'placing again costs nothing');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);
  await tapOn('lamp_lava');
  ok(await p.isVisible('.safehouse-caption >> text=/Lights (on|off)/'), 'tapping the lamp switches the lights');

  // ── decorate ──
  await p.click('.safehouse-bottom >> text=Decorate');
  ok(await p.locator('.room-marker').count() >= 15, `decorating marks the empty spots (${await p.locator('.room-marker').count()})`);
  await p.screenshot({ path: out + 'safehouse-decorate.png' });
  await p.locator('.room-marker[data-slot="arcade"]').dispatchEvent('click');
  await p.waitForSelector('[data-shop-item="pinball"]');
  ok(await p.locator('[data-shop-item="couch_thrift"]').count() === 0, 'a spot opens the shop on just that spot');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);
  await p.click('.safehouse-bottom >> text=Done');

  // ── the partner gets the same room ──
  await p.click('.safehouse-top [aria-label=Back]');
  await p.click('.demo-tag');
  await p.waitForTimeout(800);
  if (await p.$('.recap')) await p.click('.recap .btn.primary'); // Aislinn sees her monthly recap first
  await p.click('.tabbar >> text=Phone');
  ok(await p.locator('.safehouse-card:not(.arcade-card-btn) img.room-preview').count() === 1, 'the Phone screen shows a picture of the flat');
  await p.click('.safehouse-card:not(.arcade-card-btn)');
  await p.waitForSelector('.safehouse canvas.room-canvas');
  ok(await inRoom('lamp_lava') === 1, 'Aislinn sees the lava lamp David bought');

  ok(nativeDialogs === 0, 'no browser dialogs');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  process.exit(failed ? 1 : 0);
})();
