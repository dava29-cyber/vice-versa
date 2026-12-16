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

  ok(errs.length === 0, `no page errors ${errs.join(' | ')}`);
  console.log(failed ? `\n${failed} FAILED` : '\nALL CHAT CHECKS PASSED');
  await b.close();
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
