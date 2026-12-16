// Memories end to end, in the demo, with both partners on their own phone (two pages that sync):
// the timeline that fills itself (missions, milestones, the seeded memories), "on this day", filters, places,
// a new memory with photos and a place, the partner's edit, the Safehouse frame, the map's Memory lane both ways,
// a mission turned into a memory, and deleting.
const { chromium, devices } = require('playwright');
const zlib = require('zlib');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };

// a small solid PNG, made here so the check needs no files
function png(r, g, b) {
  const crc = (buf) => { let c = ~0; for (const x of buf) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1)); } return ~c >>> 0; };
  const chunk = (type, data) => { const t = Buffer.from(type); const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const c = Buffer.alloc(4); c.writeUInt32BE(crc(Buffer.concat([t, data]))); return Buffer.concat([len, t, data, c]); };
  const w = 64, h = 48, raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set([r, g, b], y * (w * 3 + 1) + 1 + x * 3);
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'] });
  const errs = [];
  const david = await ctx.newPage();
  david.on('pageerror', (e) => errs.push(e.message));
  await david.goto(BASE);
  await david.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); });
  const aislinn = await ctx.newPage();
  aislinn.on('pageerror', (e) => errs.push(e.message));
  await aislinn.addInitScript(() => sessionStorage.setItem('vv-demo-player', 'demo-aislinn'));
  const skipRecap = async (p) => { const r = p.locator('.recap .btn.primary'); if (await r.isVisible({ timeout: 2500 }).catch(() => false)) await r.click(); };
  const open = async (p) => { await p.goto(`${BASE}&tab=phone&memories&lang=en`); await skipRecap(p); await p.waitForSelector('.sheet-body.memories', { timeout: 20000 }); };
  const db = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('vv-demo-db-v3')));
  const sheet = (p) => p.locator('.sheet-body.memories');
  const text = async (p) => (await sheet(p).innerText()).replace(/\s+/g, ' ');

  await open(david);
  await open(aislinn);

  // ── the timeline fills itself ──
  let all = await text(david);
  ok(/On this day/i.test(all) && /Ice skating at Bryant Park/.test(all) && /A year ago/i.test(all), '“on this day”: the skating a year ago');
  ok(/Arcade Showdown/.test(all) && /Sunrise on the Bridge/.test(all), 'completed missions are on the timeline');
  ok(/Montauk weekend/.test(all) && /Moved in together/.test(all) && /Our first date/.test(all), 'the memories added by hand are too');
  ok(/1 year together/i.test(all) && /500 days together/i.test(all) && /The day it all started/i.test(all) && /Your first mission done/i.test(all), 'and the milestones: anniversary, 500 days, the start, the first mission');
  ok(/A cat or a dog first/.test(all) && /A dog/.test(all), 'a decision made together, with what you chose');
  ok(!/Flower Run/.test(all), 'a mission still waiting for approval is not a memory yet');
  const months = await david.locator('.mem-month .section-title').allInnerTexts();
  ok(months.length >= 4 && /December 2026/i.test(months[0]), 'grouped by month, newest first');

  // ── filters ──
  const chip = (p, name) => p.locator('.mem-filters .chip', { hasText: new RegExp(`^${name}$`, 'i') });
  await chip(david, 'Trips').click();
  let rows = await david.locator('.mem-row .mem-title').allInnerTexts();
  ok(rows.length === 1 && rows[0] === 'Montauk weekend', 'Trips: Montauk only');
  await chip(david, 'Photos').click();
  const cells = await david.locator('.mem-grid-cell').count();
  ok(cells >= 8, `Photos: a grid of every photo (${cells})`);
  await chip(david, 'Milestones').click();
  rows = await david.locator('.mem-row .mem-title').allInnerTexts();
  ok(rows.length >= 5 && rows.every((r) => /together|started|mission|cat or a dog|days/i.test(r)), 'Milestones: only milestones');
  await chip(david, 'All').click();

  // ── places ──
  await david.click('.mem-tabs .seg-btn >> nth=1');
  const places = await david.locator('.mem-place .mem-title').allInnerTexts();
  ok(places.includes('Montauk') && places.includes('Bryant Park') && places.includes('Sunrise on the Bridge'), 'Places: named places, and a pin named by its memory');
  await david.locator('.mem-place-main', { hasText: 'Montauk' }).click();
  ok(/At Montauk/i.test(await david.locator('.mem-at').innerText()), 'a place opens its own timeline');
  rows = await david.locator('.mem-row .mem-title').allInnerTexts();
  ok(rows.length === 1 && rows[0] === 'Montauk weekend', '…with only what happened there');
  await david.click('.mem-at .link-btn');
  ok(await david.locator('.mem-row').count() > 10, 'Show all brings everything back');

  // ── David adds a memory: kind, several days, two photos, one of their places, a few words ──
  await david.click('.sheet-body.memories .btn.primary:has-text("Add")');
  await david.waitForSelector('.mem-edit');
  ok(await david.locator('.mem-edit .btn.block.primary').isDisabled(), 'no title, no saving');
  await david.fill('#mem-title', 'Rooftop picnic');
  await david.locator('.mem-kinds .chip', { hasText: /^\s*Date\s*$/i }).click();
  await david.click('.mem-days .seg-btn >> nth=1');
  const d0 = await david.inputValue('.mem-dates input >> nth=0');
  await david.fill('.mem-dates input >> nth=1', d0); // the same day: saved as one day
  await david.setInputFiles('.mem-edit input[type=file]', [
    { name: 'a.png', mimeType: 'image/png', buffer: png(255, 80, 160) },
    { name: 'b.png', mimeType: 'image/png', buffer: png(80, 200, 255) },
  ]);
  await david.waitForFunction(() => document.querySelectorAll('.mem-edit-photo img').length === 2, null, { timeout: 15000 });
  ok(/2 of 8/i.test(await david.locator('.mem-edit').innerText()), 'two photos uploaded (2 of 8)');
  const place = await david.locator('.mem-edit select option >> nth=1').innerText();
  await david.selectOption('.mem-edit select', { index: 1 });
  ok(await david.inputValue('.mem-place-edit input') === place, `one of our places fills the place (${place})`);
  await david.fill('#mem-note', 'Cheap wine, good view.');
  await david.click('.mem-edit .btn.block.primary');
  await david.waitForSelector('.mem-item');
  let w = await db(david);
  const pic = w.memories.find((m) => m.title === 'Rooftop picnic');
  ok(pic && pic.created_by === 'demo-david' && pic.kind === 'date' && pic.photos.length === 2 && pic.end_day === null && pic.lat != null && pic.note === 'Cheap wine, good view.', 'saved: kind, one day, 2 photos, a pin, the note');
  ok(/Rooftop picnic/i.test(await text(david)) && /Added by David/i.test(await text(david)), 'the memory opens, added by David');

  // ── Aislinn's phone has it; she adds to the note; David sees the change ──
  await aislinn.waitForFunction(() => document.querySelector('.sheet-body.memories')?.innerText.includes('Rooftop picnic'), null, { timeout: 10000 });
  ok(true, 'Aislinn’s phone shows the new memory');
  await aislinn.locator('.mem-row', { hasText: 'Rooftop picnic' }).click();
  await aislinn.click('.mem-actions .btn:has-text("Edit memory")');
  await aislinn.fill('#mem-note', 'Cheap wine, good view. Do it again in June.');
  await aislinn.click('.mem-edit .sheet-actions .btn.primary');
  await aislinn.waitForSelector('.mem-item');
  await david.waitForFunction(() => document.querySelector('.mem-note')?.innerText.includes('Do it again in June'), null, { timeout: 10000 });
  w = await db(david);
  ok(w.memories.find((m) => m.title === 'Rooftop picnic').created_by === 'demo-david', 'the partner edits; who added it stays');

  // ── the Safehouse frame ──
  await david.click('.mem-actions .btn:has-text("Put in our frame")');
  await david.waitForTimeout(400);
  w = await db(david);
  ok(w.crew.frame_photo === pic.photos[0], 'the photo goes in the Safehouse frame');
  ok(/In the Safehouse frame/i.test(await text(david)), '…and the memory says so');

  // ── Show on map: Memory lane, with the memory as a photo pin; the pin opens the memory ──
  await david.click('.mem-placeline .btn:has-text("Show on map")');
  await david.waitForSelector('.map-mode-tag', { timeout: 8000 });
  ok(await david.locator('.sheet-body.memories').count() === 0, 'the sheet closes and the map opens');
  ok(/missions and memories/i.test(await david.locator('.map-mode-tag').innerText()), 'in Memory lane');
  const pins = await david.locator('.memory-pin').count();
  ok(pins >= 5, `pinned memories are on the map (${pins})`);
  await david.locator('.memory-pin[aria-label="Rooftop picnic"]').click({ force: true });
  await david.waitForSelector('.mem-item', { timeout: 8000 });
  ok(/Rooftop picnic/i.test(await text(david)), 'tapping a pin opens that memory');

  // ── Pick on the map hides the sheet and brings it back with the form as it was ──
  await david.click('.mem-actions .btn:has-text("Edit memory")');
  await david.fill('#mem-title', 'Rooftop picnic!');
  await david.click('.mem-place-btns .btn >> nth=0');
  await david.waitForSelector('.pick-search', { timeout: 8000 });
  ok(!(await david.locator('.sheet-wrap').first().isVisible()), 'picking on the map hides the sheet');
  await david.click('.pick-search button[aria-label="Cancel"]');
  await david.waitForSelector('.mem-edit', { state: 'visible' });
  ok(await david.inputValue('#mem-title') === 'Rooftop picnic!', '…and the form is still as it was');
  await david.click('.mem-edit .decide-back');

  // ── a mission becomes a memory with words and its photo ──
  await david.click('.mem-item .decide-back');
  await david.locator('.mem-row', { hasText: 'Sunrise on the Bridge' }).click();
  await david.click('.mem-actions .btn:has-text("Add photos and words")');
  ok(await david.inputValue('#mem-title') === 'Sunrise on the Bridge' && await david.locator('.mem-edit-photo').count() === 1, 'the form starts from the mission: title and photo');
  await david.click('.mem-edit .btn.block.primary');
  await david.waitForSelector('.mem-item');
  w = await db(david);
  ok(w.memories.some((m) => m.title === 'Sunrise on the Bridge' && m.photos.length === 1), 'saved as a memory of its own');

  // ── deleting ──
  await david.click('.mem-actions .btn:has-text("Edit memory")');
  await david.click('.mem-edit .btn.bad');
  await david.click('.confirm .btn.bad, .confirm-sheet .btn.bad, [role=alertdialog] .btn.bad');
  await david.waitForSelector('.mem-row');
  w = await db(david);
  ok(!w.memories.some((m) => m.title === 'Sunrise on the Bridge'), 'deleted');
  ok(/Sunrise on the Bridge/.test(await text(david)), '…the mission itself stays on the timeline');

  // ── the phone card ──
  await david.click('.sheet-close');
  await david.click('.tabbar .tab:has-text("Phone")');
  const cardText = await david.locator('.memories-card').innerText();
  ok(/On this day: Ice skating at Bryant Park/i.test(cardText), 'the phone card: on this day');
  ok(await david.locator('.memories-card .memories-stack img').count() === 3, '…and the three latest photos');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL OK');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
