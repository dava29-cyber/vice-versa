// The safehouse in the demo: open it, look around, tap things, buy, place, put away, decorate,
// and see the partner get the same room.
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
  const tap = (sel) => p.locator(sel).first().dispatchEvent('click');

  // ── in from the map ──
  await p.click('.safehouse-btn');
  await p.waitForSelector('.safehouse .room-svg');
  ok(await p.isVisible('.room-hint'), 'a first visit shows how to look around');
  for (const k of ['mattress', 'tv_box', 'bulb', 'couch_thrift', 'rug_neon', 'plant_monstera'])
    ok(await p.locator(`.room-svg [data-item="${k}"]`).count() === 1, `the room has the ${k}`);
  await p.screenshot({ path: out + 'safehouse-open.png' });

  // ── drag to look around ──
  const before = await p.$eval('.room-svg', (e) => e.style.transform);
  const box = await p.locator('.room-view').boundingBox();
  await p.mouse.move(box.x + 300, box.y + 300); await p.mouse.down();
  await p.mouse.move(box.x + 60, box.y + 300, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(900);
  ok(await p.$eval('.room-svg', (e) => e.style.transform) !== before, 'a drag moves the room');
  ok(!(await p.isVisible('.room-hint')), 'the hint goes once you have looked around');
  ok(await p.evaluate(() => localStorage.getItem('vv-safehouse-hint')) === '1', 'and stays gone');
  const wBefore = Number(await p.$eval('.room-svg', (e) => e.getAttribute('width')));
  await p.mouse.dblclick(box.x + 195, box.y + 300);
  await p.waitForTimeout(300);
  ok(Number(await p.$eval('.room-svg', (e) => e.getAttribute('width'))) > wBefore * 1.5, 'a double tap zooms in');
  await p.mouse.dblclick(box.x + 195, box.y + 300);
  await p.waitForTimeout(300);

  // ── a real tap on something in view reaches it (not swallowed by the drag code) ──
  await p.mouse.move(box.x + 60, box.y + 300); await p.mouse.down();
  await p.mouse.move(box.x + 330, box.y + 300, { steps: 8 }); await p.mouse.up();
  await p.waitForTimeout(1200);
  const sofa = await p.locator('.room-svg [data-item="couch_thrift"]').boundingBox();
  if (process.env.DEBUG) console.log(sofa, await p.$eval('.room-svg', (e) => e.style.transform + ' ' + e.getAttribute('width')));
  if (0) console.log(sofa, await p.evaluate(([x, y]) => { const e = document.elementFromPoint(x, y); return e.outerHTML.slice(0, 120) + ' / ' + e.closest('[data-item]')?.getAttribute('data-item'); }, [sofa.x + sofa.width / 2, sofa.y + sofa.height / 2]));
  await p.mouse.click(sofa.x + sofa.width / 2, sofa.y + sofa.height / 2);
  await p.waitForSelector('.safehouse-caption', { timeout: 3000 }).catch(() => {});
  ok(await p.isVisible('.safehouse-caption >> text=Thrift-store couch'), 'tapping the couch says what it is');
  ok(await p.isVisible('.safehouse-caption >> text=Bought by David'), 'and who bought it');
  await p.click('.safehouse-caption [aria-label=Close]');
  await tap('[data-thing="calendar"]');
  ok(await p.isVisible('.safehouse-caption >> text=/days together/i'), 'the calendar counts the days together');
  await tap('[data-thing="trophies"]');
  ok(await p.isVisible('.safehouse-caption >> text=/troph/i'), 'the shelf counts the trophies');
  await p.click('.safehouse-caption [aria-label=Close]');

  // ── the shop ──
  const cash0 = await cash();
  await p.click('.safehouse-bottom >> text=Shop');
  await p.waitForSelector('[data-shop-item="lamp_lava"]');
  ok(await p.locator('[data-shop-item="arcade"] .room-lock').count() === 1, 'the arcade is locked behind a level');
  ok(await p.locator('[data-shop-item="safe_gold"] .room-lock').count() === 1, 'the gold safe is locked behind savings');
  ok(await p.isVisible('[data-shop-item="couch_thrift"] >> text=Put away'), 'what is in the room can be put away');
  await p.click('[data-shop-item="lamp_lava"] .btn');
  await p.waitForSelector('.confirm');
  ok(await p.isVisible('.confirm >> text=Buy the lava lamp?'), 'buying asks first, in the app');
  await p.screenshot({ path: out + 'safehouse-buy.png' });
  await p.click('.confirm .btn.primary');
  await p.waitForTimeout(700);
  ok(await p.locator('.room-svg [data-item="lamp_lava"]').count() === 1, 'the lava lamp is in the room');
  ok(await p.locator('.room-svg [data-item="bulb"]').count() === 0, 'and the bulb made way for it');
  ok(await cash() === cash0 - 300, `it cost $300 of mission cash (${cash0} → ${await cash()})`);
  ok(await p.isDisabled('[data-shop-item="bed_queen"] .btn'), 'a bed for more than is left cannot be bought');
  await p.click('[data-shop-item="lamp_lava"] >> text=Put away');
  await p.waitForTimeout(500);
  ok(await p.locator('.room-svg [data-item="bulb"]').count() === 1, 'putting it away brings the bulb back');
  await p.click('[data-shop-item="lamp_lava"] >> text=Place');
  await p.waitForTimeout(500);
  ok(await p.locator('.room-svg [data-item="lamp_lava"]').count() === 1, 'and it goes back in for free');
  ok(await cash() === cash0 - 300, 'placing again costs nothing');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);

  // ── decorate ──
  await p.click('.safehouse-bottom >> text=Decorate');
  ok(await p.locator('.room-marker[data-slot="arcade"]').count() === 1, 'decorating marks the empty spots');
  await tap('.room-marker[data-slot="wall"]');
  await p.waitForSelector('[data-shop-item="poster_movie"]');
  ok(await p.locator('[data-shop-item="couch_thrift"]').count() === 0, 'a spot opens the shop on just that spot');
  await p.keyboard.press('Escape');
  await p.waitForTimeout(400);
  await p.click('.safehouse-bottom >> text=Done');
  await p.screenshot({ path: out + 'safehouse-after.png' });

  // ── the partner gets the same room ──
  await p.click('.safehouse-top [aria-label=Back]');
  await p.click('.demo-tag');
  await p.waitForTimeout(800);
  await p.click('.tabbar >> text=Phone');
  await p.click('.safehouse-card');
  await p.waitForSelector('.safehouse .room-svg');
  ok(await p.locator('.room-svg [data-item="lamp_lava"]').count() === 1, 'Aislinn sees the lava lamp David bought');
  await p.locator('.room-svg [data-item="lamp_lava"]').dispatchEvent('click');
  ok(await p.isVisible('.safehouse-caption >> text=/lights (on|off)/i'), 'tapping the lamp switches the lights');

  ok(nativeDialogs === 0, 'no browser dialogs');
  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  process.exit(failed ? 1 : 0);
})();
