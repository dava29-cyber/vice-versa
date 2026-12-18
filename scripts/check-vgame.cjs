// Playing against V (demo): Sea Battle from hiding the fleet to the last ship, V's turns and V's words,
// and 8-Ball from the break with V taking its shots. Also the spin pad and the water.
// Usage: BASE_URL=http://localhost:4175/?demo SHOTS=/dir node scripts/check-vgame.cjs
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
const SHOTS = process.env.SHOTS;
let failed = 0;
const ok = (c, m) => { console.log((c ? '✓ ' : '✗ ') + m); if (!c) failed++; };
const shot = (p, n) => (SHOTS ? p.screenshot({ path: `${SHOTS}/${n}.png` }) : null);

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ ...devices['iPhone 13'], deviceScaleFactor: SHOTS ? 2 : 1 });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); });
  await p.goto(BASE + '&arcade');
  const r = p.locator('.recap .btn.primary'); if (await r.isVisible({ timeout: 2500 }).catch(() => false)) await r.click();
  await p.waitForSelector('.cabinet');
  ok(await p.locator('.cabinet-sea .play-v').isVisible() && await p.locator('.cabinet-pool .play-v').isVisible(), 'Sea Battle and 8-Ball offer a game with V');
  ok(await p.locator('.cabinet-skyline >> text=Practice').isVisible(), 'Skyline keeps its practice mode');
  await p.click('.cabinet-skyline .play-v');
  await p.waitForSelector('.vs-v .sky-stage');
  await p.waitForTimeout(1000);
  await p.locator('.sky-stage').dispatchEvent('pointerdown');
  await p.waitForSelector('.sky-score:text-is("1")');
  ok(await p.getAttribute('.turn-pill', 'data-turn') === 'them', 'V gets the second floor');
  await p.waitForSelector('.sky-score:text-is("2")');
  await p.waitForSelector('.sky-sub >> text=Your floor');
  ok(await p.getAttribute('.turn-pill', 'data-turn') === 'me', 'V stacks on your tower and hands it back');
  await p.click('.vs-v [aria-label="Back"]');
  await p.click('.cabinet-skyline .play-v');
  await p.waitForSelector('.sky-score:text-is("2")');
  await p.locator('.sky-stage').dispatchEvent('pointerdown');
  await p.waitForSelector('.vs-v[data-status="done"]');
  ok(await p.isVisible('.arcade-result-title >> text=V wins'), 'an immediate miss on the resumed tower gives V the win');
  await p.click('.vs-v-again');
  ok(await p.textContent('.sky-score') === '0', 'rematch resets the tower');
  await p.click('.vs-v [aria-label="Back"]');

  // ── Sea Battle ──
  await p.click('.cabinet-sea .play-v');
  await p.waitForSelector('.vs-v .harbor');
  await p.click('.harbor >> text=Ready');
  await p.waitForSelector('.vs-v[data-status="active"]');
  ok(await p.getAttribute('.turn-pill', 'data-turn') === 'me', 'your fleet is in: you fire first');
  const vFleet = await p.evaluate(() => {
    const k = Object.keys(localStorage).find((x) => x.startsWith('vv-vgame-sea-'));
    const s = JSON.parse(localStorage.getItem(k));
    const f = s.fleets[s.match.id + ':v-bot'];
    return f.flatMap((x) => Array.from({ length: x.len }, (_, i) => (x.dir === 'h' ? x.r * 10 + x.c + i : (x.r + i) * 10 + x.c)));
  });
  ok(vFleet.length === 17, 'V hid a full fleet');
  ok(await p.evaluate(() => getComputedStyle(document.querySelector('.sea-grid'), '::before').animationName) === 'sea-swell', 'the water moves');
  // two hits keep the turn, a miss hands it to V
  for (const c of vFleet.slice(0, 2)) {
    await p.click(`.sea-board.active .sea-cell[data-cell="${c}"]`);
    await p.waitForTimeout(150);
  }
  ok(await p.getAttribute('.turn-pill', 'data-turn') === 'me', 'hits keep your turn against V too');
  const water = [...Array(100).keys()].find((c) => !vFleet.includes(c));
  await p.click(`.sea-board.active .sea-cell[data-cell="${water}"]`);
  await p.waitForTimeout(200);
  ok(await p.getAttribute('.turn-pill', 'data-turn') === 'them' && await p.locator('.sea-board.active').count() === 0, 'your miss: V’s turn, your board locks');
  await p.waitForSelector('.turn-pill[data-turn="me"]', { timeout: 30000 });
  const vShots = await p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('vv-vgame-sea-')); const s = JSON.parse(localStorage.getItem(k)); return s.match.state.shots['v-bot'] || []; });
  ok(vShots.length >= 1 && !vShots[vShots.length - 1].hit, 'V fired until it missed, then handed the turn back');
  ok(vShots.slice(0, -1).every((s) => s.hit), '…and every shot before the miss was a hit');
  await shot(p, 'vgame-sea');
  // finish: sink everything
  for (const c of vFleet.slice(2)) {
    await p.waitForSelector('.turn-pill[data-turn="me"]', { timeout: 30000 });
    await p.click(`.sea-board.active .sea-cell[data-cell="${c}"]`).catch(() => {});
    await p.waitForTimeout(120);
  }
  await p.waitForSelector('.vs-v[data-status="done"]', { timeout: 30000 }).catch(() => {});
  ok(await p.isVisible('text=/You win/i'), 'sinking V’s last ship wins');
  await p.waitForTimeout(300);
  ok(await p.locator('.v-says.on').count() === 1, 'V has something to say about it');
  await shot(p, 'vgame-sea-end');
  await p.click('.vs-v-again');
  await p.waitForSelector('.vs-v .harbor');
  ok(true, 'a new game starts from the harbor');

  // ── 8-Ball ──
  await p.click('.arcade-top .icon-btn >> nth=0');
  await p.waitForSelector('.cabinet');
  await p.click('.cabinet-pool .play-v');
  await p.waitForSelector('.vs-v [data-testid="pool-canvas"]');
  ok(await p.getAttribute('.turn-pill', 'data-turn') === 'me', 'you break');
  // spin pad: top right of the cue ball
  const pad = await p.locator('.pool-spin-ball').boundingBox();
  await p.mouse.click(pad.x + pad.width * 0.85, pad.y + pad.height * 0.2);
  ok(/Follow/i.test(await p.textContent('.pool-spin')) && /Right/i.test(await p.textContent('.pool-spin')), 'the spin pad sets follow and right spin');
  await p.mouse.click(pad.x + pad.width / 2, pad.y + pad.height / 2);
  ok(/Centre|Center/i.test(await p.textContent('.pool-spin')), 'and back to the centre');
  // break: pull the power bar all the way
  const bar = await p.locator('.pool-power').boundingBox();
  await p.mouse.move(bar.x + bar.width / 2, bar.y + 2);
  await p.mouse.down();
  await p.mouse.move(bar.x + bar.width / 2, bar.y + bar.height - 2, { steps: 6 });
  await p.mouse.up();
  // the shot plays, then V may shoot (it plays back too), until it's your turn again or the game ends
  const st = () => p.evaluate(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('vv-vgame-pool-')); return JSON.parse(localStorage.getItem(k)).match; });
  await p.waitForFunction(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('vv-vgame-pool-')); return JSON.parse(localStorage.getItem(k)).match.seq >= 1; }, null, { timeout: 30000 });
  ok((await st()).state.broken, 'the break is played');
  await p.waitForFunction(() => { const k = Object.keys(localStorage).find((x) => x.startsWith('vv-vgame-pool-')); const m = JSON.parse(localStorage.getItem(k)).match; return m.last_move && m.last_move.by === 'v-bot' || m.status === 'done'; }, null, { timeout: 60000 }).catch(() => {});
  const m = await st();
  ok(m.last_move?.by === 'v-bot' || m.turn === m.created_by, 'V takes its shots when the turn is its');
  await p.waitForSelector('.turn-pill[data-turn="me"]', { timeout: 90000 }).catch(() => {});
  ok(await p.getAttribute('.turn-pill', 'data-turn') === 'me' || (await st()).status === 'done', 'and the turn comes back to you');
  await shot(p, 'vgame-pool');
  ok(errs.length === 0, 'no page errors ' + JSON.stringify(errs));
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL OK');
  process.exit(failed ? 1 : 0);
})();
