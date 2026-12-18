// Settings, pushed from the Phone's gear: seven groups, and everything in them still works. Theme and language
// apply at once, notifications and privacy open as pages, the data export downloads, the chat wallpaper switch is
// saved, the couple and the profile can be edited, a photo can be changed and removed, Back and Escape close.
// Usage: `npx vite preview --port 4173`, then BASE_URL='http://localhost:4173/?demo' node scripts/check-settings.cjs
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:4173/?demo';
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };
const GROUPS = ['profile', 'couple', 'notify', 'privacy', 'appearance', 'language', 'data', 'feedback'];

(async () => {
  const b = await chromium.launch();
  const ctx = await b.newContext({ viewport: { width: 390, height: 744 }, isMobile: true, hasTouch: true, acceptDownloads: true });
  const p = await ctx.newPage();
  const errs = [];
  p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(BASE);
  await p.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); });
  const skipRecap = async () => { const r = p.locator('.recap .btn.primary'); if (await r.isVisible({ timeout: 2500 }).catch(() => false)) await r.click(); };
  const db = () => p.evaluate(() => JSON.parse(localStorage.getItem('vv-demo-db-v3')));
  const david = async () => (await db()).profiles.find((x) => x.id === 'demo-david');
  await p.goto(`${BASE}&tab=phone&lang=en`); await skipRecap();
  await p.waitForSelector('.phone-screen');

  // ── the gear opens Settings, with its seven groups ──
  await p.click('.phone-gear');
  await p.waitForSelector('.settings');
  const groups = await p.$$eval('.settings .settings-group', (g) => g.map((x) => x.dataset.group));
  ok(JSON.stringify(groups) === JSON.stringify(GROUPS), 'seven groups in order: ' + groups.join(', '));

  // ── appearance and language ──
  await p.click('[aria-label="Appearance"] >> text=Day');
  ok(await p.evaluate(() => document.documentElement.dataset.theme) === 'light', 'Day applies at once');
  await p.click('[aria-label="Appearance"] >> text=Night');
  await p.click('.lang-seg [lang=ru]');
  await p.waitForTimeout(300);
  ok(/Настройки/.test(await p.locator('.settings .push-title').innerText()), 'Russian applies at once (the header says Настройки)');
  await p.click('.lang-seg [lang=en]');
  await p.waitForTimeout(300);

  // ── the chat wallpaper switch ──
  ok(await p.evaluate(() => localStorage.getItem('vv-chat-wall')) === null && await p.getAttribute('.wall-row .switch', 'aria-checked') === 'true', 'the wallpaper is on by default');
  await p.click('.wall-row .switch');
  ok(await p.evaluate(() => localStorage.getItem('vv-chat-wall')) === '0' && await p.getAttribute('.wall-row .switch', 'aria-checked') === 'false', 'the switch turns it off');
  await p.click('.wall-row .switch');
  ok(await p.evaluate(() => localStorage.getItem('vv-chat-wall')) === '1', '…and on');

  // ── notifications and privacy open as pages; Back returns to the list ──
  await p.click('.settings .notify-row');
  ok(await p.waitForSelector('.settings .notify-cat', { timeout: 5000 }).then(() => true).catch(() => false), 'notifications open as a page');
  await p.click('.settings .push-back');
  await p.click('.settings .privacy-row');
  ok(await p.waitForSelector('.settings .privacy', { timeout: 5000 }).then(() => true).catch(() => false), 'privacy opens as a page');
  await p.keyboard.press('Escape');
  ok(await p.isVisible('.settings .privacy-row'), 'Escape on a page goes back to the list');

  // ── the data export ──
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.settings .export-row')]);
  const data = JSON.parse(require('node:fs').readFileSync(await dl.path(), 'utf8'));
  ok(/^vice-versa-\d{4}-\d{2}-\d{2}\.json$/.test(dl.suggestedFilename()) && data.me?.name === 'David', 'export downloads my data as JSON');
  await p.click('.settings .leave-row');
  ok(await p.isVisible('.settings .leave-card'), 'delete account opens its page');
  await p.click('.settings .push-back');

  // ── the couple ──
  await p.fill('#crew-name', 'Night Owls');
  await p.click('.crew-save');
  await p.waitForTimeout(400);
  ok((await db()).crew.name === 'Night Owls', 'the crew name is saved');
  await p.click('.mode-seg [role=radio]:has-text("Together")');
  await p.waitForTimeout(300);
  ok((await db()).crew.mode === 'together', 'how you live is saved');

  // ── the profile: name, photo change and removal ──
  await p.click('.settings .profile-row');
  await p.waitForSelector('.profile-sheet');
  await p.fill('#me-name', 'Dave');
  const jpeg = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#e0457b'; g.fillRect(0, 0, 64, 64); return c.toDataURL('image/jpeg', 0.9).split(',')[1]; });
  await p.setInputFiles('.profile-sheet [data-photo-input]', { name: 'me.jpg', mimeType: 'image/jpeg', buffer: Buffer.from(jpeg, 'base64') });
  await p.waitForSelector('.profile-sheet .photo-remove', { timeout: 8000 });
  ok(await p.locator('.profile-sheet .avatar img').count() === 1, 'the new photo shows in the sheet');
  await p.click('.profile-sheet .btn.primary');
  await p.waitForTimeout(500);
  let me = await david();
  ok(me.name === 'Dave' && !!me.avatar_path, 'name and photo are saved');
  ok(await p.locator('.settings .profile-row .avatar img').count() === 1, 'the Settings row shows the photo');
  await p.click('.settings .profile-row');
  await p.click('.profile-sheet .photo-remove');
  await p.click('.profile-sheet .btn.primary');
  await p.waitForTimeout(500);
  me = await david();
  ok(me.avatar_path === null, 'the photo can be removed');
  ok(await p.locator('.settings .profile-row .avatar img').count() === 0 && /D/.test(await p.locator('.settings .profile-row .avatar').innerText()), '…and the letter comes back');

  // ── Back and Escape close ──
  await p.click('.settings .push-back');
  ok(await p.locator('.settings').count() === 0 && await p.isVisible('.phone-screen'), 'Back returns to the Phone');
  await p.click('.phone-gear');
  await p.waitForSelector('.settings');
  await p.keyboard.press('Escape');
  ok(await p.locator('.settings').count() === 0, 'Escape closes Settings');
  await p.click('.tabbar .tab:has-text("Map")');
  await p.click('.tabbar .tab:has-text("Phone")');
  ok(await p.locator('.settings').count() === 0, 'and they stay closed when the Phone comes back');

  // ── the photo everywhere; without one, or when it can't load, the letter with its colour ring ──
  const A = await ctx.newPage();
  A.on('pageerror', (e) => errs.push('A: ' + e.message));
  await A.addInitScript(() => sessionStorage.setItem('vv-demo-player', 'demo-aislinn'));
  const clear = async (q) => {
    await q.waitForTimeout(800);
    for (let i = 0; i < 8 && await q.locator('.ov, .recap').first().isVisible().catch(() => false); i++) {
      const btn = q.locator('.ov .btn.primary, .recap .btn.primary').first();
      if (await btn.isVisible().catch(() => false)) await btn.click().catch(() => {}); else await q.locator('.ov').first().click({ position: { x: 10, y: 10 } }).catch(() => {});
      await q.waitForTimeout(500);
    }
  };
  const setPhoto = async (path, url) => {
    const d = await db();
    d.profiles.find((x) => x.id === 'demo-david').avatar_path = path;
    await p.evaluate(([d, path, url]) => { localStorage.setItem('vv-demo-db-v3', JSON.stringify(d)); if (path) localStorage.setItem('vv-photo-' + path, url); }, [d, path, url]);
  };
  // David's avatar in each place: his Phone card, his marker on the map, the Stats head-to-head; her chat header and feed
  const places = async () => {
    const at = async (q, query, ready, sel) => {
      await q.goto(BASE + '&' + query); await clear(q);
      await q.waitForSelector(ready, { timeout: 20000 });
      const el = q.locator(sel).first();
      await el.waitFor({ timeout: 8000 }).catch(() => {});
      await q.waitForTimeout(700);
      const photo = await el.getAttribute('data-photo').catch(() => null);
      const img = await el.locator('img').count().catch(() => 0);
      const letter = (await el.innerText().catch(() => '')).trim();
      return photo === 'true' && img === 1 ? 'photo' : photo === 'false' && img === 0 && /^D/.test(letter) ? 'letter' : `broken(${photo},${img},${letter})`;
    };
    return {
      phone: await at(p, 'tab=phone', '.phone-screen', '.me-card .avatar'),
      map: await at(p, 'tab=map', '.map-screen .hud-top', '.player-blip.self .avatar'),
      stats: await at(p, 'tab=progress', '.h2h', '.h2h-side:has-text("Dave") .avatar'),
      chat: await at(A, 'chat', '.chat .chat-list', '.chat-head .avatar'),
      feed: await at(A, 'activity', '.sheet-body.activity', '.act-row:has-text("Dave") .avatar'),
    };
  };
  // something of his in her feed: a plan he adds
  await p.goto(BASE + '&tab=jobs&calendar'); await clear(p);
  await p.waitForSelector('.calendar', { timeout: 20000 });
  await p.click('.cal-day-head .btn.primary');
  await p.fill('.event-sheet input[data-autofocus]', 'Avatar night');
  await p.click('.event-sheet .btn.primary.block');
  await p.waitForTimeout(600);
  const jpeg64 = await p.evaluate(() => { const c = document.createElement('canvas'); c.width = 64; c.height = 64; const g = c.getContext('2d'); g.fillStyle = '#2fa8d0'; g.fillRect(0, 0, 64, 64); return c.toDataURL('image/jpeg', 0.9); });
  await setPhoto('avatar-ok.jpg', jpeg64);
  let seen = await places();
  ok(Object.values(seen).every((v) => v === 'photo'), 'his photo shows on the Phone, the map, Stats, her chat and her feed ' + JSON.stringify(seen));
  await setPhoto(null);
  seen = await places();
  ok(Object.values(seen).every((v) => v === 'letter'), 'without a photo, the letter shows in all of them ' + JSON.stringify(seen));
  await setPhoto('avatar-broken.jpg', 'data:image/jpeg;base64,AAAA');
  seen = await places();
  ok(Object.values(seen).every((v) => v === 'letter'), 'a photo that cannot load falls back to the letter, never a broken image ' + JSON.stringify(seen));

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL OK');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
