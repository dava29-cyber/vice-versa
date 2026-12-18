// The arcade in the demo, on two phones (David and Aislinn share one browser, like two tabs):
// the Phone card, the hub, Skyline practice and a Skyline duel, Sea Battle from invite to the
// last ship, 8-Ball from a foul to the called 8, giving up, declining, history, and the
// Safehouse pool table and arcade cabinet as ways in.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
const DB = 'vv-demo-db-v3';
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };
const W = 1270, L = 2540, R = 28.575, RAIL = 120;
// SHOTS=/some/dir saves a picture at each step worth seeing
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
  const db = (p, fn, arg) => p.evaluate(({ k, f, a }) => { const d = JSON.parse(localStorage.getItem(k)); const r = new Function('d', 'a', f)(d, a); localStorage.setItem(k, JSON.stringify(d)); return r; }, { k: DB, f: fn, a: arg });
  const confirm = async (p, label) => { await p.click(`.confirm button:has-text("${label}")`); };
  const mine = (p) => p.waitForSelector('.turn-pill.mine', { timeout: 15000 });

  const D = await open('D');
  await D.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await go(D);
  await D.waitForSelector('.tabbar', { timeout: 20000 });
  await skipRecap(D);

  // ── the way in from the phone ──
  await D.click('.tabbar >> text=Phone').catch(() => {});
  await D.waitForSelector('.hub-tile[data-hub=arcade]', { timeout: 8000 });
  ok(true, 'the Phone menu has the arcade');
  await D.click('.hub-tile[data-hub=arcade]');
  await D.waitForSelector('.cabinet', { timeout: 10000 });
  ok(await D.locator('.cabinet').count() === 3, 'the hub has three cabinets');
  for (const k of ['sea', 'pool', 'skyline']) ok(await D.locator(`.cabinet-${k} img.cabinet-art[src^="data:image"]`).count() > 0, `${k} has a picture`);
  ok(await D.isVisible('text=Finished games show up here.'), 'an empty history says what goes there');
  await shot(D, '01-hub');

  // ── Skyline practice ──
  await D.click('.cabinet-skyline >> text=Practice');
  await D.waitForSelector('.sky-canvas');
  await D.waitForTimeout(500);
  let over = false;
  for (let i = 0; i < 40 && !over; i++) {
    await D.waitForTimeout(950 + (i % 3) * 120);
    await D.locator('.sky-stage').dispatchEvent('pointerdown');
    over = await D.isVisible('.game-skyline .arcade-result');
  }
  await shot(D, '02-skyline-practice');
  const score = Number(await D.textContent('.sky-score'));
  ok(score > 0, `practice stacks floors (score ${score})`);
  if (!over) { // keep going until it misses: tap at once, the block starts off the tower
    for (let i = 0; i < 4 && !over; i++) { await D.locator('.sky-stage').dispatchEvent('pointerdown'); await D.waitForTimeout(1500); over = await D.isVisible('.game-skyline .arcade-result'); }
  }
  ok(over, 'a block that misses the tower ends the run');
  await D.waitForTimeout(800); await shot(D, '03-skyline-over');
  ok(await D.isVisible('.game-skyline .arcade-result >> text=/record|best/i'), 'the end shows the personal record');
  await D.click('.game-skyline .arcade-result >> text=Play again');
  ok(await D.textContent('.sky-score') === '0', 'play again starts a new tower');
  await go(D, 'arcade');
  await D.waitForSelector('.cabinet');
  ok(/best \d+/.test(await D.textContent('.cabinet-skyline')), 'the hub keeps the best score');

  // ── decline and cancel ──
  await D.click('.cabinet-sea .btn.primary');
  await D.waitForSelector('.harbor');
  const A = await open('A', 'arcade');
  await A.waitForSelector('.cabinet');
  ok(await A.locator('.cabinet-sea .cabinet-invite').count() === 1, 'the invite shows on her hub');
  await A.click('.cabinet-sea .cabinet-invite >> text=Not now');
  await D.waitForSelector('.game-sea[data-status="declined"]', { timeout: 10000 });
  ok(true, 'David sees the invite declined');
  await go(D, 'arcade'); await D.waitForSelector('.cabinet');
  await D.click('.cabinet-pool .btn.primary');
  await D.waitForSelector('.game-pool[data-status="invited"]');
  await D.click('[aria-label="Cancel game"]');
  await confirm(D, 'Cancel game');
  await D.waitForSelector('.game-pool[data-status="declined"]', { timeout: 10000 });
  ok(true, 'an invite can be called off');

  // ── Skyline duel: turns on one tower, then giving up ──
  await go(D, 'arcade'); await D.waitForSelector('.cabinet');
  await D.click('.cabinet-skyline .btn.primary');
  await D.waitForSelector('.game-skyline');
  await go(A, 'arcade'); await A.waitForSelector('.cabinet');
  await A.click('.cabinet-skyline .cabinet-invite .btn.primary');
  for (let round = 0; round < 2; round++) {
    for (const [p, who] of [[D, 'David'], [A, 'Aislinn']]) {
      await p.waitForSelector('.sky-sub >> text=Your floor', { timeout: 15000 });
      const lvl = await db(p, 'return d.games.find(g => g.game === "skyline" && g.mode === "duel" && g.status === "active").state.floors.length');
      await p.waitForTimeout(150000 / (140 + (lvl - 1) * 5) - 40); // the floor slides in from 1.5 floors away
      const before = await db(p, 'return d.games.find(g => g.game === "skyline" && g.mode === "duel" && g.status === "active")?.seq');
      await p.locator('.sky-stage').dispatchEvent('pointerdown');
      await p.waitForTimeout(900);
      const after = await db(p, 'return d.games.find(g => g.game === "skyline" && g.mode === "duel")?.seq');
      ok(after === before + 1, `${who} places a floor (round ${round + 1})`);
      if (process.env.DEBUG) console.log(JSON.stringify(await db(p, 'const m = d.games.find(g => g.game === "skyline" && g.mode === "duel"); return [m.status, m.last_move, m.state.floors.map(f => [f.x, f.z, f.w, f.d].map(Math.round))]')));
    }
  }
  await shot(A, '04-skyline-duel');
  const floors = await db(D, 'return d.games.find(g => g.game === "skyline" && g.mode === "duel").state.floors.length');
  ok(floors >= 3, `both build one tower (${floors} floors)`);
  await mine(D);
  await D.click('[aria-label="Give up"]');
  await confirm(D, 'Give up');
  await A.waitForSelector('.game-skyline .arcade-result.won, .arcade-result >> text=/You win/i', { timeout: 10000 });
  ok(await A.isVisible('text=/You win/i'), 'giving up hands her the win');

  // ── Sea Battle: place, fire, sink everything ──
  await go(D, 'arcade'); await D.waitForSelector('.cabinet');
  await D.click('.cabinet-sea .btn.primary');
  await D.waitForSelector('.harbor');
  await shot(D, '05-sea-harbor');
  await D.click('.harbor >> text=Shuffle');
  await D.click('.harbor >> text=Ready');
  await D.waitForSelector('text=/Waiting for Aislinn/');
  ok(true, 'David’s fleet waits for her');
  await go(A, 'arcade'); await A.waitForSelector('.cabinet');
  await A.click('.cabinet-sea .cabinet-invite .btn.primary');
  await A.waitForSelector('.harbor');
  await A.click('.harbor >> text=Ready');
  const seaId = await db(D, 'return d.games.find(g => g.game === "sea" && g.status === "active").id');
  ok(!!seaId, 'both fleets in: the battle starts');
  const theirs = await D.evaluate((id) => {
    const f = JSON.parse(localStorage.getItem('vv-demo-fleets-v1'))[id + ':demo-aislinn'];
    return f.flatMap((s) => Array.from({ length: s.len }, (_, i) => (s.dir === 'h' ? s.r * 10 + s.c + i : (s.r + i) * 10 + s.c)));
  }, seaId);
  ok(theirs.length === 17, 'her fleet is 17 cells');
  ok(await D.locator('.sea-cell.ship').count() <= 17, 'David cannot see her ships on his screen');
  // the rules of a turn, on both phones: a hit fires again, so does sinking a ship; only a miss passes the turn
  const fireD = async (cell) => {
    await mine(D);
    await D.click(`.sea-board.active .sea-cell[data-cell="${cell}"]`);
    await D.waitForFunction((c) => document.querySelector(`.sea-board-wrap.big .sea-cell[data-cell="${c}"]`)?.className.match(/hit|sunk|miss/), cell, { timeout: 10000 });
  };
  const turnOf = (p) => p.getAttribute('.turn-pill', 'data-turn');
  const hitsOnHer = () => A.locator('.sea-board-wrap.small .sea-cell.hit, .sea-board-wrap.small .sea-cell.sunk').count();
  const herLocked = async () => (await A.locator('.sea-board.active').count()) === 0 && (await turnOf(A)) === 'them';
  let sunkSeen = false, streakOk = true, lockedOk = true, syncOk = true;
  const firstShip = theirs.slice(0, 5); // the carrier
  for (const c of firstShip) {
    await fireD(c);
    if (await D.isVisible('text=/sunk|sank/i')) sunkSeen = true;
    await D.waitForTimeout(150);
    if ((await turnOf(D)) !== 'me') streakOk = false;
    await A.waitForFunction((n) => document.querySelectorAll('.sea-board-wrap.small .sea-cell.hit, .sea-board-wrap.small .sea-cell.sunk').length >= n, firstShip.indexOf(c) + 1, { timeout: 10000 }).catch(() => { syncOk = false; });
    if (!(await herLocked())) lockedOk = false;
  }
  ok(streakOk, 'hit, hit, hit, hit, sunk: David keeps shooting the whole time');
  ok(sunkSeen && await D.isVisible('text=/Fire again/i'), 'sinking a ship is announced, and he fires again');
  ok(lockedOk, 'meanwhile her board is locked and her pill says it is his turn');
  ok(syncOk && await hitsOnHer() === 5, 'each of his shots shows up on her phone');
  await fireD(theirs[5]);
  ok((await turnOf(D)) === 'me', 'a hit on the next ship: still his turn');
  const water = [...Array(100).keys()].find((c) => !theirs.includes(c));
  await fireD(water);
  await mine(A);
  ok((await turnOf(D)) === 'them' && await D.locator('.sea-board.active').count() === 0, 'his miss passes the turn, and his board locks');
  await A.waitForSelector('text=/Your shot/i', { timeout: 5000 }).catch(() => {});
  ok(await A.isVisible('text=/missed/i') || await A.isVisible('text=/Your shot/i'), 'she is told it is her shot');
  const hisCells = await D.evaluate((id) => {
    const f = JSON.parse(localStorage.getItem('vv-demo-fleets-v1'))[id + ':demo-david'];
    return f.flatMap((s) => Array.from({ length: s.len }, (_, i) => (s.dir === 'h' ? s.r * 10 + s.c + i : (s.r + i) * 10 + s.c)));
  }, seaId);
  const herWater = [...Array(100).keys()].find((c) => !hisCells.includes(c));
  await A.click(`.sea-board.active .sea-cell[data-cell="${hisCells[0]}"]`);
  await A.waitForTimeout(300);
  ok((await turnOf(A)) === 'me', 'her hit: she fires again');
  await A.click(`.sea-board.active .sea-cell[data-cell="${herWater}"]`);
  await mine(D);
  ok(true, 'her miss hands it back to David');
  for (let i = 6; i < theirs.length; i++) {
    await fireD(theirs[i]);
    if (i < theirs.length - 1 && (await turnOf(D)) !== 'me') streakOk = false;
  }
  ok(streakOk, 'he sinks the rest of her fleet in one streak');
  await shot(D, '06-sea-battle');
  await D.waitForSelector('.game-sea[data-status="done"]', { timeout: 10000 });
  ok(await D.isVisible('text=/You win/i'), 'the last ship wins it');
  await A.waitForSelector('.game-sea[data-status="done"]', { timeout: 10000 });
  ok(await A.isVisible('text=/David wins/i'), 'she sees who won');
  await A.waitForTimeout(800); await shot(A, '07-sea-end');
  ok(await A.locator('.sea-ship.ghost, .sea-ghost').count() > 0, 'after the game her board shows where his fleet was');

  // ── 8-Ball: a foul, ball in hand, call the 8 ──
  await go(D, 'arcade'); await D.waitForSelector('.cabinet');
  await D.click('.cabinet-pool .btn.primary');
  await go(A, 'arcade'); await A.waitForSelector('.cabinet');
  await A.click('.cabinet-pool .cabinet-invite .btn.primary');
  await A.waitForSelector('.pool-canvas');
  const poolId = await db(D, `
    const m = d.games.find(g => g.game === "pool" && g.status === "active"); const W = a.W, L = a.L;
    const balls = []; for (let n = 0; n <= 15; n++) balls.push({ n, x: 100 + n * 60, y: 1200, in: true });
    const put = (n, x, y) => Object.assign(balls[n], { x, y, in: false });
    put(0, W / 2, L * 0.75); put(8, W - 200, 200); put(12, 200, L - 300);
    m.state = { balls, groups: { [m.created_by]: "solids", [m.opponent]: "stripes" }, open: false, broken: true, ballInHand: false, fouls: 0 };
    m.turn = m.opponent; m.seq += 1; m.last_move = null; return m.id;`, { W, L });
  await go(D, 'game=' + poolId); await go(A, 'game=' + poolId);
  const at = async (p, x, y) => { const r = await p.locator('.pool-canvas').boundingBox(); const s = r.width / (W + 2 * RAIL); return { x: r.x + (RAIL + x) * s, y: r.y + (RAIL + y) * s }; };
  const pull = async (p, f) => {
    const bar = await p.locator('.pool-power').boundingBox();
    await p.mouse.move(bar.x + bar.width / 2, bar.y + 3); await p.mouse.down();
    for (let i = 1; i <= 8; i++) { await p.mouse.move(bar.x + bar.width / 2, bar.y + bar.height * f * i / 8); await p.waitForTimeout(16); }
    await p.mouse.up();
  };
  await A.waitForSelector('.pool-power:not(.off)', { timeout: 10000 });
  let c = await at(A, W / 2, L - 80); await A.mouse.click(c.x, c.y);
  await pull(A, 0.12);
  await D.waitForSelector('.pool-power:not(.off)', { timeout: 15000 });
  await D.waitForTimeout(500);
  ok(/fouled.*Ball in hand/i.test(await D.textContent('.pool-note')), 'her miss is a foul: ball in hand for David');
  const cue = await db(D, 'return d.games.find(g => g.id === a).state.balls[0]', poolId);
  const from = await at(D, cue.x, cue.y), to = await at(D, W - 200 - 360 * Math.SQRT1_2, 200 + 360 * Math.SQRT1_2);
  await D.mouse.move(from.x, from.y); await D.mouse.down();
  for (let i = 1; i <= 12; i++) { await D.mouse.move(from.x + (to.x - from.x) * i / 12, from.y + (to.y - from.y) * i / 12); await D.waitForTimeout(16); }
  await D.mouse.up();
  c = await at(D, W - 200, 200); await D.mouse.click(c.x, c.y);
  await pull(D, 0.3); await D.waitForTimeout(150);
  ok(/Call a pocket/i.test(await D.textContent('.pool-note')), 'on the 8 a pocket has to be called first');
  c = await at(D, W + 0.55 * R, -0.55 * R); await D.mouse.click(c.x, c.y);
  await D.waitForTimeout(150);
  ok(/Calling the top right/i.test(await D.textContent('.pool-note')), 'the called pocket is shown');
  await shot(D, '08-pool-call');
  await pull(D, 0.3);
  await D.waitForSelector('.game-pool[data-status="done"]', { timeout: 15000 });
  ok(await D.isVisible('text=/You win/i'), 'the called 8 wins');
  await A.waitForSelector('.game-pool[data-status="done"]', { timeout: 15000 });
  await A.waitForTimeout(3000);
  ok(await A.isVisible('text=/David wins/i'), 'she watches the shot and sees she lost');
  await shot(D, '09-pool-win');

  // ── history and the phone card ──
  await go(D, 'arcade'); await D.waitForSelector('.cabinet');
  ok(await D.locator('.arcade-history li').count() >= 3, `finished duels are in the history (${await D.locator('.arcade-history li').count()})`);
  await D.click('.cabinet-sea .btn.primary');
  await go(A); await A.click('.tabbar >> text=Phone').catch(() => {});
  await A.waitForSelector('.hub-tile[data-hub=arcade]');
  ok(/Sea Battle|invite|challenge/i.test(await A.textContent('.hub-tile[data-hub=arcade]')), 'her Phone card mentions the invite');
  ok(/\d/.test(await A.textContent('.hub-tile[data-hub=arcade] .hub-badge')), 'with a count');

  // ── the safehouse as a way in ──
  await db(D, `d.room = (d.room || []).filter(r => r.item_key !== "pool_table" && r.item_key !== "arcade");
    for (const k of ["pool_table", "arcade"]) d.room.push({ id: "test-" + k, crew_id: d.crew.id, item_key: k, bought_by: "demo-david", price: 0, placed: true, created_at: new Date().toISOString() });`);
  await go(D);
  await D.click('.safehouse-btn');
  await D.waitForSelector('.safehouse canvas.room-canvas');
  await D.waitForTimeout(800);
  const tap = async (key) => {
    const a = await D.getAttribute(`.sr-only [data-item="${key}"]`, 'data-at');
    const [lx, ly] = a.split(',').map((v) => parseFloat(v) / 100);
    const r = await D.locator('.room-layer').boundingBox();
    await D.mouse.click(r.x + r.width * lx, r.y + r.height * ly); await D.waitForTimeout(400);
  };
  await tap('pool_table');
  await D.waitForSelector('.confirm >> text=Play 8-Ball?', { timeout: 5000 }).catch(() => {});
  ok(await D.isVisible('.confirm >> text=Play 8-Ball?'), 'the pool table offers a game of 8-Ball');
  await shot(D, '10-safehouse-pool-table');
  await D.keyboard.press('Escape'); await D.click('.confirm-wrap', { position: { x: 5, y: 5 } }).catch(() => {});
  await D.waitForTimeout(300);
  if (await D.isVisible('.arcade')) await D.click('.arcade [aria-label="Back"]');
  await tap('arcade');
  await D.waitForSelector('.cabinet', { timeout: 5000 }).catch(() => {});
  ok(await D.isVisible('.cabinet'), 'the arcade cabinet opens the arcade');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(failed ? `\n${failed} FAILED` : '\nALL ARCADE CHECKS PASSED');
  process.exit(failed ? 1 : 0);
})();
