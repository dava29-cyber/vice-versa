// The couple's chat, in the demo, with both partners on their own phone (two pages that sync):
// the badge, opening and reading, two ticks, typing, sending and receiving, the badge while closed,
// sending without a connection (a clock, then once), Enter and the draft, a narrow phone in Russian.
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
  // the month recap and other full-screen moments can arrive a little late: close them until none is left
  const clearOv = async (p) => {
    await p.waitForTimeout(900);
    for (let i = 0; i < 8 && await p.locator('.ov, .recap').first().isVisible().catch(() => false); i++) {
      const btn = p.locator('.ov .btn.primary, .recap .btn.primary').first();
      if (await btn.isVisible().catch(() => false)) await btn.click().catch(() => {});
      else await p.locator('.ov').first().click({ position: { x: 10, y: 10 } }).catch(() => {});
      await p.waitForTimeout(600);
    }
  };
  const go = async (p, q) => { await p.goto(BASE + (q ? '&' + q : '')); await clearOv(p); };
  const open = async (who, q) => {
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errs.push(who + ': ' + e.message));
    if (who === 'A') await p.addInitScript(() => sessionStorage.setItem('vv-demo-player', 'demo-aislinn'));
    await go(p, q); return p;
  };
  const db = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)), DB);
  const badge = async (p) => {
    const l = p.locator('.chat-btn:visible .chat-badge');
    return (await l.isVisible().catch(() => false)) ? (await l.innerText()) : '';
  };
  const openChat = async (p) => { await p.click('.chat-btn:visible'); await p.waitForSelector('.chat .chat-list', { timeout: 8000 }); await p.waitForTimeout(600); };
  const closeChat = async (p) => { await p.click('.chat-back'); await p.waitForSelector('.chat', { state: 'detached', timeout: 4000 }); };
  const bubble = (p, text) => p.locator(`.bubble:has-text("${text}")`).last();
  // finger gestures on a bubble, as the phone sends them
  const touchAt = (loc, type, dx) => loc.evaluate((el, [type, dx]) => {
    const r = el.getBoundingClientRect();
    const x = r.left + 24 + dx, y = r.top + r.height / 2;
    const t = new Touch({ identifier: 1, target: el, clientX: x, clientY: y });
    el.dispatchEvent(new TouchEvent(type, { bubbles: true, cancelable: true, touches: type === 'touchend' ? [] : [t], targetTouches: type === 'touchend' ? [] : [t], changedTouches: [t] }));
  }, [type, dx]);
  const swipe = async (loc, dx) => {
    await touchAt(loc, 'touchstart', 0);
    for (let i = 1; i <= 8; i++) await touchAt(loc, 'touchmove', (dx * i) / 8);
    await touchAt(loc, 'touchend', dx);
  };
  const longPress = async (p, loc) => { await touchAt(loc, 'touchstart', 0); await p.waitForTimeout(650); await touchAt(loc, 'touchend', 0); await p.waitForTimeout(200); };
  const jpeg = async (p, hue) => Buffer.from(await p.evaluate((h) => {
    const c = document.createElement('canvas'); c.width = 800; c.height = 600;
    const x = c.getContext('2d'); x.fillStyle = `hsl(${h},70%,50%)`; x.fillRect(0, 0, 800, 600);
    return c.toDataURL('image/jpeg', 0.8).split(',')[1];
  }, hue), 'base64');

  const D = await open('D');
  await D.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); });
  await go(D, 'tab=jobs');
  await D.waitForSelector('.screen-header', { timeout: 20000 });
  const A = await open('A', 'tab=jobs');
  await A.waitForSelector('.screen-header', { timeout: 20000 });

  // ── the badge and opening the chat ──
  await D.bringToFront();
  await D.waitForTimeout(800);
  ok(await D.locator('.chat-btn:visible').count() === 1, 'the chat button sits in the header, next to the bell');
  ok(await badge(D) === '1', `David’s chat badge shows the one unread message (${await badge(D)})`);
  await openChat(D);
  ok(await D.locator('.chat-day').count() >= 2, 'the conversation is split by days');
  ok(await bubble(D, 'Want me to pick anything up?').isVisible(), 'the seeded messages are there, the newest at the bottom');
  ok(await bubble(D, 'Want me to pick anything up?').getAttribute('data-mine') === 'false', '…Aislinn’s on the other side');
  ok(await bubble(D, 'Groceries done').getAttribute('data-mine') === 'true', '…and David’s own on his side');
  ok(/Aislinn/.test(await D.locator('.chat-head').innerText()), 'the header names the partner');
  await shot(D, 'chat-01-open');
  await D.waitForTimeout(1200);
  const reads = (await db(D)).chat.reads;
  const newest = (await db(D)).chat.messages.filter((m) => m.sender === 'demo-aislinn').map((m) => m.created_at).sort().pop();
  ok(reads.find((r) => r.user_id === 'demo-david').last_read_at >= newest, 'reading the bottom marks the chat read');
  ok((await db(D)).chat.reads.find((r) => r.user_id === 'demo-david').active_until > new Date().toISOString(), 'the chat says it is open (no push meanwhile)');

  await A.bringToFront();
  await openChat(A);
  ok(await bubble(A, 'Want me to pick anything up?').locator('.ticks[data-seen="true"]').count() === 1, 'Aislinn sees two ticks: David has read it');

  // ── typing and a new message ──
  await D.bringToFront();
  await D.click('.chat-input');
  await D.keyboard.type('Pizza tonight?', { delay: 60 });
  await A.bringToFront();
  ok(/typing/i.test(await A.locator('.chat-status').innerText({ timeout: 3000 }).catch(() => '')), 'Aislinn sees “typing…” while David types');
  await D.bringToFront();
  await D.keyboard.press('Enter');
  await D.waitForTimeout(500);
  ok(await D.locator('.chat-input').inputValue() === '', 'Enter sends and empties the field');
  ok(await bubble(D, 'Pizza tonight?').getAttribute('data-mine') === 'true', 'the message shows on David’s side');
  await A.bringToFront();
  await A.waitForTimeout(800);
  ok(await bubble(A, 'Pizza tonight?').isVisible().catch(() => false), 'Aislinn gets it');
  await shot(A, 'chat-02-received');
  ok((await db(A)).chat.messages.filter((m) => m.body === 'Pizza tonight?').length === 1, 'it is saved once');
  ok(!((await db(A)).activity ?? []).some((a) => a.category === 'chat' && a.recipient === 'demo-aislinn' && !a.read_at), 'with the chat open, its line in the feed is read at once');
  await D.bringToFront();
  await D.waitForTimeout(1500);
  ok(await bubble(D, 'Pizza tonight?').locator('.ticks[data-seen="true"]').count() === 1, '…and David sees two ticks');

  // ── the badge while closed ──
  await A.bringToFront();
  await closeChat(A);
  ok(await badge(A) === '', 'Aislinn’s badge is clear after reading');
  await D.bringToFront();
  await D.fill('.chat-input', 'Also wine');
  await D.click('.chat-send');
  await A.bringToFront();
  await A.waitForTimeout(1200);
  ok(await badge(A) === '1', `a message while the chat is closed shows on the badge (${await badge(A)})`);
  const bellN = await A.locator('.bell:visible .bell-badge').innerText().catch(() => '0');
  await A.click('.bell:visible'); await A.waitForSelector('.activity');
  ok(await A.locator('.act-row[data-kind^="chat."]').count() === 0, `no chat line in the bell’s feed (bell shows ${bellN || '0'})`);
  await A.keyboard.press('Escape'); await A.waitForTimeout(400);

  // ── no connection: a clock, then sent once ──
  await D.bringToFront();
  await ctx.setOffline(true);
  await D.fill('.chat-input', 'On my way');
  await D.click('.chat-send');
  await D.waitForTimeout(400);
  ok(await bubble(D, 'On my way').getAttribute('data-pending') === 'true', 'offline, the message shows with a clock');
  ok(!(await db(D)).chat.messages.some((m) => m.body === 'On my way'), '…and is not sent yet');
  await shot(D, 'chat-03-offline');
  await ctx.setOffline(false);
  await D.waitForTimeout(1500);
  ok((await db(D)).chat.messages.filter((m) => m.body === 'On my way').length === 1, 'back online, it is sent once');
  ok(await bubble(D, 'On my way').getAttribute('data-pending') !== 'true', '…and the clock goes');
  ok(!(await D.evaluate(() => localStorage.getItem('vv-chat-outbox') || '[]')).includes('On my way'), '…and leaves the outbox');

  // ── the draft survives closing ──
  await D.fill('.chat-input', 'half a thought');
  await closeChat(D);
  await openChat(D);
  ok(await D.locator('.chat-input').inputValue() === 'half a thought', 'the draft is still there after closing');
  await D.fill('.chat-input', 'line one');
  await D.keyboard.press('Shift+Enter');
  await D.keyboard.type('line two');
  ok((await D.locator('.chat-input').inputValue()) === 'line one\nline two', 'Shift+Enter makes a new line');
  await D.fill('.chat-input', '');

  // ── a reply by swiping, a reaction by long press, a double tap ──
  await A.bringToFront();
  await openChat(A);
  await swipe(bubble(A, 'Pizza tonight?'), 90);
  ok(/Pizza tonight\?/.test(await A.locator('.reply-bar').innerText({ timeout: 2000 }).catch(() => '')), 'a swipe to the right starts a reply');
  await A.fill('.chat-input', 'Yes, pepperoni');
  await A.keyboard.press('Enter');
  await D.bringToFront();
  await D.waitForTimeout(900);
  ok(/Pizza tonight\?/.test(await bubble(D, 'Yes, pepperoni').locator('.bubble-quote').innerText().catch(() => '')), 'David sees the reply with the quote');
  await longPress(D, bubble(D, 'Yes, pepperoni'));
  ok(await D.locator('.msg-menu').isVisible().catch(() => false), 'a long press opens the menu');
  ok(await D.locator('.msg-menu .msg-react').count() === 6, '…with the six reactions');
  await shot(D, 'chat-06a-menu');
  ok(await D.locator('.msg-menu .msg-edit, .msg-menu .msg-delete').count() === 0, '…and no edit or delete on her message');
  await D.click('.msg-menu .msg-react[data-emoji="🔥"]');
  await A.bringToFront();
  await A.waitForTimeout(900);
  ok(await bubble(A, 'Yes, pepperoni').locator('xpath=..').locator('.react-chip[data-emoji="🔥"]').count() === 1, 'Aislinn sees the 🔥');
  await D.bringToFront();
  await bubble(D, 'Leaving work now').dblclick();
  await D.waitForTimeout(600);
  ok(await bubble(D, 'Leaving work now').locator('xpath=..').locator('.react-chip[data-emoji="❤️"]').count() === 1, 'a double tap gives a ❤️');
  await bubble(D, 'Leaving work now').locator('xpath=..').locator('.react-chip[data-emoji="❤️"]').click();
  await D.waitForTimeout(600);
  ok(await bubble(D, 'Leaving work now').locator('xpath=..').locator('.react-chip').count() === 0, 'tapping my own reaction takes it back');
  await shot(D, 'chat-06-reply-react');

  // ── edit and delete ──
  await longPress(D, bubble(D, 'Also wine'));
  await D.click('.msg-menu .msg-edit');
  await D.waitForTimeout(200);
  ok(await D.locator('.edit-bar').isVisible() && await D.locator('.chat-input').inputValue() === 'Also wine', `editing puts the old text in the field (${await D.locator('.edit-bar').isVisible()} “${await D.locator('.chat-input').inputValue()}”)`);
  await D.fill('.chat-input', 'Also red wine');
  await D.keyboard.press('Enter');
  await A.bringToFront();
  await A.waitForTimeout(900);
  ok(await bubble(A, 'Also red wine').locator('.edited').count() === 1, 'Aislinn sees the new text, marked edited');
  await D.bringToFront();
  ok(await D.locator('.chat-input').inputValue() === '', 'after the edit the field is empty again');
  await longPress(D, bubble(D, 'Also red wine'));
  await D.click('.msg-menu .msg-delete');
  await D.click('.confirm-actions .btn:not(.ghost)');
  await D.waitForTimeout(800);
  const deleted = (await db(D)).chat.messages.find((m) => m.client_id && m.deleted_at);
  ok(deleted && deleted.body === '', 'deleting clears the message for both');
  ok(await D.locator('.bubble.deleted').count() >= 1, 'David sees “Message deleted”');
  await A.bringToFront();
  await A.waitForTimeout(600);
  ok(/Message deleted/.test(await A.locator('.bubble.deleted').last().innerText().catch(() => '')), '…and so does Aislinn');
  await D.bringToFront();
  await longPress(D, D.locator('.bubble.deleted').last());
  ok(await D.locator('.msg-edit').count() === 0, 'a deleted message has nothing to edit');
  if (await D.locator('.msg-menu').isVisible().catch(() => false)) { await D.keyboard.press('Escape'); await D.waitForTimeout(200); }

  // ── photos and a GIF that is too big ──
  ok(await D.locator('.chat-attach').isVisible(), 'the clip is next to the field');
  const before = (await db(D)).chat.messages.length;
  await D.setInputFiles('.chat-file', [
    { name: 'one.jpg', mimeType: 'image/jpeg', buffer: await jpeg(D, 200) },
    { name: 'two.jpg', mimeType: 'image/jpeg', buffer: await jpeg(D, 20) },
  ]);
  await D.waitForTimeout(2500);
  const pics = (await db(D)).chat.messages.slice(before).filter((m) => m.media_kind === 'photo');
  ok(pics.length === 2 && pics.every((m) => m.media_w === 800 && m.media_h === 600), `two photos, two messages, with their size (${pics.length})`);
  await D.locator('.bubble-media').last().click();
  ok(await D.locator('.media-viewer').isVisible({ timeout: 2000 }).catch(() => false), 'a tap opens the photo on the whole screen');
  await shot(D, 'chat-07-viewer');
  await D.click('.media-close');
  await D.waitForSelector('.media-viewer', { state: 'detached', timeout: 2000 }).catch(() => {});
  ok(await D.locator('.media-viewer').count() === 0, '…and ✕ closes it');
  // ── the look: calm bubbles, borderless photos, spacing by run, the wallpaper, the keyboard ──
  const look = await D.evaluate(() => {
    const light = (c) => { const m = c.match(/[\d.]+/g).map(Number); const [r, g, b] = c.startsWith('color(') ? m.map((x) => x * 255) : m; return (Math.max(r, g, b) + Math.min(r, g, b)) / 510; };
    const mine = document.querySelector('.bubble-row.mine .bubble:not(.media-only):not(.deleted)');
    const bg = getComputedStyle(mine).backgroundImage;
    const stops = bg === 'none' ? [] : (bg.match(/(rgba?|color)\([^)]*\)/g) || []).map(light);
    // the bubble's paint comes from the bubble tokens, not the sunset
    const probe = document.createElement('i'); document.querySelector('.chat').append(probe);
    const tok = ['--bubble-out', '--bubble-out-top'].map((v) => { probe.style.color = `var(${v})`; return getComputedStyle(probe).color; });
    probe.remove();
    const paints = bg === 'none' ? [getComputedStyle(mine).backgroundColor] : (bg.match(/(rgba?|color)\([^)]*\)/g) || []);
    const fromTokens = paints.length > 0 && paints.every((c) => tok.includes(c));
    const photo = document.querySelector('.bubble.media-only');
    const rows = [...document.querySelectorAll('.chat-list > .bubble-row')];
    const inRun = [], between = [];
    for (let i = 1; i < rows.length; i++) {
      if (rows[i].previousElementSibling !== rows[i - 1]) continue; // a day pill or a system line in between
      const gap = rows[i].querySelector('.bubble').getBoundingClientRect().top - rows[i - 1].getBoundingClientRect().bottom;
      (rows[i].querySelector('.bubble').dataset.first === 'false' ? inRun : between).push(Math.round(gap));
    }
    return { bg, stops, fromTokens, photoBorder: photo ? getComputedStyle(photo).borderTopWidth : null, inRun, between, wall: document.querySelector('.chat').dataset.wall };
  });
  ok(look.fromTokens && (look.bg === 'none' || (look.stops.length >= 2 && Math.max(...look.stops) - Math.min(...look.stops) < 0.12)), `my bubbles are one calm colour from the bubble tokens (${look.bg.slice(0, 60)})`);
  ok(look.photoBorder === '0px', `a photo has no frame (${look.photoBorder})`);
  ok(look.inRun.length > 0 && look.inRun.every((g) => g <= 4), `messages in a run sit close (${look.inRun.join(',')})`);
  ok(look.between.length > 0 && look.between.every((g) => g >= 10), `a new run starts with air (${look.between.join(',')})`);
  ok(look.wall === 'on', `the wallpaper is on by default (${look.wall})`);
  await D.evaluate(() => { localStorage.setItem('vv-chat-wall', '0'); dispatchEvent(new Event('vv-chat-wall')); });
  await D.waitForTimeout(200);
  ok(await D.locator('.chat').getAttribute('data-wall') === 'off', '…and the Settings switch turns it off');
  await D.evaluate(() => { localStorage.setItem('vv-chat-wall', '1'); dispatchEvent(new Event('vv-chat-wall')); });
  // the keyboard: the visible screen shrinks to 400 px; the field stays above it and the newest message in view
  const full = D.viewportSize();
  await D.setViewportSize({ width: full.width, height: 400 });
  await D.waitForTimeout(500);
  const kb = await D.evaluate(() => {
    const c = document.querySelector('.chat-composer').getBoundingClientRect();
    const l = document.querySelector('.chat-list').getBoundingClientRect();
    const last = [...document.querySelectorAll('.chat-list .bubble')].pop().getBoundingClientRect();
    return { composer: Math.round(c.bottom), lastTop: Math.round(last.top), lastBottom: Math.round(last.bottom), listTop: Math.round(l.top), composerTop: Math.round(c.top), vh: Math.round(visualViewport.height) };
  });
  ok(kb.composer <= 400, `with the keyboard up, the field stays on screen (bottom ${kb.composer} of ${kb.vh})`);
  ok(kb.lastBottom <= kb.composerTop + 1 && kb.lastBottom > kb.listTop, `…and the newest message stays in view (${kb.lastTop}…${kb.lastBottom}, field at ${kb.composerTop})`);
  await shot(D, 'chat-08-keyboard');
  await D.setViewportSize(full);
  await D.waitForTimeout(300);
  const n0 = (await db(D)).chat.messages.length;
  await D.setInputFiles('.chat-file', [{ name: 'huge.gif', mimeType: 'image/gif', buffer: Buffer.concat([Buffer.from('GIF89a'), Buffer.alloc(9 * 1024 * 1024)]) }]);
  await D.waitForTimeout(800);
  ok(/8 MB/.test(await D.locator('.toast').last().innerText().catch(() => '')), 'a 9 MB GIF says it is too big');
  ok((await db(D)).chat.messages.length === n0, '…and nothing is sent');

  // ── search ──
  await D.fill('.chat-input', 'Table at Carbone is booked');
  await D.keyboard.press('Enter');
  await D.waitForTimeout(500);
  await D.click('.chat-search');
  await D.fill('.chat-search-input', 'carbone');
  await D.waitForTimeout(800);
  ok(await D.locator('.search-hit').count() === 1, 'searching “carbone” finds the one message');
  await D.locator('.search-hit').first().click();
  await D.waitForTimeout(300);
  ok(await D.locator('.bubble.flash:has-text("Carbone")').count() === 1, 'a tap on the result shows the message, lit up');
  await shot(D, 'chat-08-search');

  // ── live cards and «share to chat» ──
  const card = (p, type, text) => p.locator(`.chat-card[data-type="${type}"]:has-text("${text}")`).last();
  const share = async (p, caption) => {
    await p.locator('.share-chat:visible').first().click();
    await p.waitForSelector('.share-caption', { timeout: 3000 });
    if (caption) await p.fill('.share-caption', caption);
    await p.click('.confirm .btn.primary');
    await p.waitForTimeout(700);
  };
  await closeChat(D).catch(() => {});
  // 1. a date invitation shows as a card in both chats
  await go(D, 'tab=jobs&calendar');
  await D.waitForSelector('.calendar', { timeout: 20000 });
  await D.click('.cal-day-head .btn.primary');
  await D.fill('.event-sheet input[data-autofocus]', 'Jazz at Smalls');
  await D.click('.invite-toggle');
  await D.click('.event-sheet .btn.primary.block');
  await D.waitForTimeout(600);
  await go(D, 'chat'); await D.waitForSelector('.chat .chat-list'); await D.waitForTimeout(600);
  ok(await card(D, 'plan', 'Jazz at Smalls').isVisible().catch(() => false), 'a date invitation shows as a plan card in my chat');
  await go(A, 'chat'); await A.waitForSelector('.chat .chat-list'); await A.waitForTimeout(600);
  const inv = card(A, 'plan', 'Jazz at Smalls');
  ok(await inv.isVisible().catch(() => false) && await inv.locator('.invite-no').count() === 1, '…and in hers, with the answer buttons');
  await shot(A, 'chat-09-plan-card');
  // 2. «can't» with a note, from the card
  await inv.locator('.invite-no').click();
  await A.fill('.invite-why', 'Working late');
  await A.click('.invite-send');
  ok(await A.waitForSelector('.mood[data-mood="sad"]', { timeout: 4000 }).then(() => true).catch(() => false), 'answering no in the card shows the sad face');
  await A.locator('.mood').click({ position: { x: 5, y: 5 } }).catch(() => {});
  await A.waitForTimeout(1500);
  const noLine = (p) => p.locator('.chat-sys[data-system="date.no"]:has-text("Working late")');
  ok(await noLine(A).count() >= 1, 'her chat shows the answer line with the note');
  await D.waitForTimeout(1500);
  ok(await noLine(D).count() >= 1, '…and so does mine');
  // 3. a place, with a caption; «Open» takes her to it on the map
  await go(D, 'tab=map'); await D.waitForSelector('.map-screen .hud-top', { timeout: 20000 }); await D.waitForTimeout(1500);
  await D.locator('.place-pin[aria-label="Office"]').evaluate((e) => e.click());
  await D.waitForSelector('.place-card');
  await share(D, 'Lunch here?');
  ok(/chat/i.test(await D.locator('.toast').last().innerText().catch(() => '')) && await D.locator('.toast .toast-action').count() === 1, 'sharing says it went to the chat and offers to open it');
  await go(A, 'chat'); await A.waitForSelector('.chat .chat-list'); await A.waitForTimeout(800);
  const office = card(A, 'place', 'Office');
  ok(await office.isVisible().catch(() => false), 'she gets the place card');
  ok(await A.locator('.bubble:has(.chat-card[data-type="place"]):has-text("Lunch here?")').count() >= 1, '…with the caption');
  await office.locator('.card-open').click();
  await A.waitForTimeout(1500);
  ok(await A.locator('.chat').count() === 0 && await A.locator('.place-card:has-text("Office")').isVisible().catch(() => false), '«Open» closes the chat and shows the place on the map');
  // 4. a mission offered to her: she accepts it from the card
  const fixture = await db(D);
  const roof = fixture.missions.find((m) => m.title === 'Rooftop Rendezvous');
  Object.assign(roof, { status: 'offered', accepted_at: null });
  await D.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [DB, fixture]);
  await go(D, `mission=${roof.id}`); await D.waitForSelector('.mission-sheet, .sheet', { timeout: 8000 }); await D.waitForTimeout(500);
  await share(D, '');
  await go(A, 'chat'); await A.waitForSelector('.chat .chat-list'); await A.waitForTimeout(800);
  const roofCard = card(A, 'mission', 'Rooftop Rendezvous');
  ok(await roofCard.locator('.card-accept').count() === 1, 'an offered mission comes with Accept');
  await roofCard.locator('.card-accept').click();
  await A.waitForTimeout(1200);
  ok((await db(A)).missions.find((m) => m.id === roof.id).status === 'active', 'Accept in the card starts the mission');
  // 5. a private goal has no share button; a shared one does
  await go(A, 'tab=bank&bank=goals'); await A.waitForSelector('.goal-card:has-text("New camera")', { timeout: 10000 });
  ok(await A.locator('.goal-card:has-text("New camera") .share-chat').count() === 0, 'her private goal has no share button');
  ok(await A.locator('.goal-card .share-chat').count() >= 1, '…a shared goal does');
  // 6. a shared plan is deleted: the card says so
  const gone = await db(D);
  gone.events = gone.events.filter((e) => e.title !== 'Jazz at Smalls');
  await D.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [DB, gone]);
  await go(D, 'chat'); await D.waitForSelector('.chat .chat-list'); await D.waitForTimeout(800);
  ok(/deleted/i.test(await D.locator('.chat-card.gone').last().innerText().catch(() => '')), 'a deleted plan’s card says it is gone');
  await shot(D, 'chat-10-cards');
  // 7. my data export holds my chat messages, only mine
  await closeChat(D).catch(() => {});
  await go(D, 'settings'); await D.waitForSelector('.settings');
  const [dl] = await Promise.all([D.waitForEvent('download'), D.click('.settings .export-row')]);
  const data = JSON.parse(require('node:fs').readFileSync(await dl.path(), 'utf8'));
  ok(Array.isArray(data.chat_messages) && data.chat_messages.length > 0 && data.chat_messages.every((m) => m.sender === 'demo-david'), `the export holds my chat messages, only mine (${data.chat_messages?.length})`);

  // ── a narrow phone in Russian, and an empty chat ──
  const n = await b.newContext({ viewport: { width: 320, height: 640 }, isMobile: true, hasTouch: true });
  const N = await n.newPage();
  N.on('pageerror', (e) => errs.push('N: ' + e.message));
  await N.addInitScript(() => { localStorage.setItem('vv-intro-seen', '1'); });
  const saved = await db(D);
  for (const pr of saved.profiles) if (pr.id === 'demo-david') pr.locale = 'ru';
  await N.goto(BASE + '&lang=ru');
  await N.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [DB, saved]);
  await N.goto(BASE + '&chat&lang=ru'); await clearOv(N);
  await N.waitForSelector('.chat .chat-list', { timeout: 20000 });
  await N.waitForTimeout(800);
  const head = await N.locator('.chat-head').innerText();
  ok(/Aislinn/.test(head) && /[а-я]/i.test(head + await N.locator('.chat-input').getAttribute('placeholder')), 'the header and the field speak Russian — ' + head.replace(/\n/g, ' / '));
  const over = await N.evaluate(() => [...document.querySelectorAll('.chat *')].filter((e) => e.getBoundingClientRect().right > innerWidth + 1).map((e) => e.className).slice(0, 5));
  ok(over.length === 0, `nothing spills off a 320 px phone ${over.join(', ')}`);
  await shot(N, 'chat-04-ru-320');
  const empty = structuredClone(saved);
  empty.chat = { messages: [], reactions: [], reads: [] };
  await N.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [DB, empty]);
  await N.reload(); await clearOv(N);
  await N.waitForSelector('.chat-empty', { timeout: 20000 });
  ok(/тихо/i.test(await N.locator('.chat-empty').innerText()) && /Aislinn/.test(await N.locator('.chat-empty').innerText()), 'an empty chat invites you to write, in Russian');
  await shot(N, 'chat-05-empty-ru');
  // «share to chat» never crowds a narrow phone
  const uk = await db(N); for (const pr of uk.profiles) if (pr.id === 'demo-david') pr.locale = 'uk';
  await N.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [DB, uk]);
  await N.goto(BASE + '&tab=map&lang=uk'); await clearOv(N);
  await N.waitForSelector('.map-screen .hud-top', { timeout: 20000 }); await N.waitForTimeout(1500);
  await N.locator('.place-pin[aria-label="Office"]').evaluate((e) => e.click());
  await N.waitForSelector('.place-card');
  const planH = await N.locator('.place-card-actions .btn.primary').evaluate((e) => { const r = document.createRange(); r.selectNodeContents(e); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; });
  const planTxt = await N.locator('.place-card-actions .btn.primary').innerText();
  ok(/Запланувати/i.test(planTxt) && await N.locator('.place-card .share-chat').count() === 1 && planH === 1, `on the map, «plan» stays on one line next to «share», in Ukrainian (${planH} line(s))`);
  await N.goto(BASE + '&tab=bank&bank=goals&lang=ru'); await clearOv(N);
  await N.waitForSelector('.goal-card', { timeout: 20000 });
  ok(await N.locator('.goal-card .share-chat.icon-only').count() >= 1 && await N.locator('.goal-card .share-chat:not(.icon-only)').count() === 0, 'a goal shares with a small icon, not a whole row');
  await N.goto(BASE + '&arcade&lang=ru'); await clearOv(N);
  await N.waitForSelector('.cabinet', { timeout: 20000 });
  await N.click('.cabinet-skyline .btn.primary'); await N.waitForSelector('.game-skyline');
  const fits = await N.evaluate(() => { const g = document.querySelector('.arcade-game .arcade-top .grow'); const t = g.querySelector('.arcade-title'); return t.scrollWidth <= g.clientWidth + 1; });
  ok(fits, 'the game title fits its header on a 320 px phone');
  await N.locator('.arcade-game .arcade-top .icon-btn').first().click();
  await N.waitForSelector('.cabinet-skyline');
  ok(await N.locator('.cabinet-skyline .share-chat').count() === 1, 'a game in progress is shared from its cabinet');

  ok(errs.length === 0, `no page errors ${errs.join(' | ')}`);
  console.log(failed ? `\n${failed} FAILED` : '\nALL CHAT CHECKS PASSED');
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
