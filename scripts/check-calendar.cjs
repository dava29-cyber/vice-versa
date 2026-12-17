// The calendar in the demo, on two phones (David and Aislinn share one browser, like two tabs):
// open it from a link and from the Jobs tab, see the planned days, add, edit, turn into a mission,
// delete, change month, and the Next up line on the Phone screen.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
const DB = 'vv-demo-db-v3';
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };
const shot = (p, name) => (process.env.SHOTS ? p.screenshot({ path: `${process.env.SHOTS}/${name}.png` }) : null);
const pad = (n) => String(n).padStart(2, '0');
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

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
  const events = (p) => p.evaluate((k) => JSON.parse(localStorage.getItem(k)).events, DB);

  const D = await open('D');
  await D.evaluate(() => { localStorage.clear(); sessionStorage.clear(); });
  await go(D, 'calendar');
  await D.waitForSelector('.calendar', { timeout: 20000 });
  ok(true, 'a ?calendar link opens the calendar');
  const today = ymd(new Date());
  ok(await D.locator('.cal-day').count() % 7 === 0 && await D.locator('.cal-day').count() >= 35, 'the month is drawn in full weeks');
  ok(await D.locator(`.cal-day.today[data-day="${today}"]`).count() === 1, 'today is marked');
  ok(await D.locator('.cal-wd').first().textContent() === 'Mon', 'weeks start on Monday');
  const seeded = (await events(D)).find((e) => e.title === 'Dinner at Carbone');
  if (seeded.day.slice(0, 7) !== today.slice(0, 7)) await D.click('[aria-label="Next month"]');
  ok(await D.locator(`.cal-day[data-day="${seeded.day}"] .cal-dots i.ev`).count() === 1, 'a planned day has a dot');
  await D.click(`.cal-day[data-day="${seeded.day}"]`);
  ok(await D.isVisible('.cal-row >> text=Dinner at Carbone'), 'tapping the day lists what is on it');
  ok(await D.isVisible('.cal-row >> text=8:00 PM'), 'with its time');
  await shot(D, 'cal-01-month');

  // Aislinn has the calendar open too
  const A = await open('A', 'calendar');
  await A.waitForSelector('.calendar');

  // David adds brunch in five days
  const d5 = new Date(); d5.setDate(d5.getDate() + 5); const day5 = ymd(d5);
  if (day5.slice(0, 7) !== (await D.getAttribute('.cal-day.sel', 'data-day')).slice(0, 7)) await D.click(day5 > seeded.day ? '[aria-label="Next month"]' : '[aria-label="Previous month"]');
  await D.click(`.cal-day[data-day="${day5}"]`);
  await D.click('.cal-day-head >> text=Add');
  await D.waitForSelector('.event-sheet');
  ok(await D.inputValue('.event-sheet input[type=date]') === day5, 'a new plan starts on the chosen day');
  ok(await D.isDisabled('.event-sheet >> text=Add to the calendar'), 'it needs a name first');
  await D.fill('.event-sheet input[placeholder^="e.g."]', 'Brunch');
  await D.click('.event-sheet .toggle-row >> text=All day');
  await D.fill('.event-sheet input[type=time]', '11:30');
  await D.click('.event-sheet .chip >> text=Home');
  await shot(D, 'cal-02-add');
  await D.click('.event-sheet >> text=Add to the calendar');
  await D.waitForSelector('.event-sheet', { state: 'detached' });
  ok(await D.isVisible('.cal-row >> text=Brunch'), 'the plan is on the day');
  ok(await D.isVisible('.cal-row >> text=11:30 AM'), 'at its time');
  ok(await D.isVisible('.cal-row >> text=Home'), 'and its place');
  const brunch = (await events(D)).find((e) => e.title === 'Brunch');
  ok(brunch && brunch.day === day5 && brunch.at_time === '11:30' && brunch.created_by === 'demo-david', 'saved as typed, by David');

  // ... and Aislinn sees it without reloading
  if (day5.slice(0, 7) !== (await A.getAttribute('.cal-day.sel', 'data-day')).slice(0, 7)) await A.click('[aria-label="Next month"]');
  await A.waitForSelector(`.cal-day[data-day="${day5}"] .cal-dots i.ev`, { timeout: 5000 }).catch(() => {});
  ok(await A.locator(`.cal-day[data-day="${day5}"] .cal-dots i.ev`).count() === 1, 'the partner’s calendar shows it at once');
  await A.click(`.cal-day[data-day="${day5}"]`);
  // she renames it
  await A.click('.cal-row >> text=Brunch');
  await A.waitForSelector('.event-sheet');
  ok(await A.isVisible('.event-sheet >> text=Edit plan'), 'either partner can open a plan to edit');
  await A.fill('.event-sheet input[placeholder^="e.g."]', 'Brunch at Sadelle’s');
  await A.click('.event-sheet >> text=Save');
  await A.waitForSelector('.event-sheet', { state: 'detached' });
  await D.waitForSelector('.cal-row >> text=Brunch at Sadelle’s', { timeout: 5000 }).catch(() => {});
  ok(await D.isVisible('.cal-row >> text=Brunch at Sadelle’s'), 'her edit reaches David');

  // David turns it into a mission
  await D.click('.cal-row >> text=Brunch at Sadelle’s');
  await D.click('.event-sheet >> text=Make it a mission');
  await D.waitForSelector('.composer', { timeout: 5000 });
  ok(await D.inputValue('.composer input[placeholder="e.g. Operation Breakfast"]') === 'Brunch at Sadelle’s', 'the mission composer starts with the plan’s name');
  const dl = await D.locator('.composer input[type="datetime-local"]').inputValue();
  ok(dl === `${day5}T11:30`, `and its day and time as the deadline (${dl})`);
  await D.waitForTimeout(900); // let the sheet finish sliding in
  await shot(D, 'cal-03-mission');
  await D.keyboard.press('Escape');
  const close = D.locator('.composer [aria-label="Close"]');
  if (await close.isVisible().catch(() => false)) await close.click();
  await D.waitForTimeout(400);

  // Aislinn deletes it
  await A.click('.cal-row >> text=Brunch at Sadelle’s');
  await A.click('.event-sheet [aria-label="Delete"]');
  await A.click('.confirm button:has-text("Delete")');
  await A.waitForTimeout(500);
  ok(!(await A.isVisible('.cal-row >> text=Brunch')), 'a deleted plan leaves the day');
  ok(!(await events(A)).some((e) => e.title.startsWith('Brunch')), 'and the calendar');

  // the months move
  const title0 = await D.textContent('.cal-month');
  await D.click('[aria-label="Next month"]');
  ok(await D.textContent('.cal-month') !== title0, 'next month');
  await D.click('[aria-label="Previous month"]');
  ok(await D.textContent('.cal-month') === title0, 'and back');

  // Next up on the Phone screen
  await go(D);
  await D.click('.tabbar >> text=Phone');
  await D.waitForSelector('.today-next', { timeout: 5000 }).catch(() => {});
  ok(/Dinner at Carbone/.test(await D.textContent('.today-next').catch(() => '')), 'the Phone screen says what is next');
  await shot(D, 'cal-04-phone');
  await D.click('.today-next');
  await D.waitForSelector('.calendar');
  ok(await D.getAttribute('.cal-day.sel', 'data-day') === seeded.day, 'and opens the calendar on that day');
  // the list is one tap away
  await D.click('.view-switch >> text=Missions');
  ok(await D.isVisible('.jobs-filter .chip >> text=My jobs'), 'List brings the jobs back');
  ok(await D.evaluate(() => localStorage.getItem('vv-jobs-view')) === 'list', 'and the choice is remembered');

  // the narrowest phone: the month fits, and today's cell is a cell like the rest
  {
    const n = await ctx.newPage();
    await n.setViewportSize({ width: 320, height: 640 });
    await n.goto(`${BASE}&tab=jobs&lang=en`);
    const r = n.locator('.recap .btn.primary'); if (await r.isVisible({ timeout: 2500 }).catch(() => false)) await r.click();
    await n.click('.view-switch >> text=Calendar').catch(() => {});
    await n.waitForSelector('.cal-grid');
    const fit = await n.evaluate(() => {
      const g = document.querySelector('.cal-grid').getBoundingClientRect();
      const cells = [...document.querySelectorAll('.cal-day')].map((c) => Math.round(c.getBoundingClientRect().width));
      const today = document.querySelector('.cal-day.today');
      return { right: g.right, page: document.documentElement.scrollWidth, cells: new Set(cells).size, todayFlex: today ? getComputedStyle(today).flexDirection + ' ' + getComputedStyle(today).display : '' };
    });
    ok(fit.right <= 320 && fit.page <= 321, `the month fits 320 px (grid ends at ${Math.round(fit.right)}, page ${fit.page})`);
    ok(fit.cells === 1, `every day is the same width (${fit.cells} widths; today: ${fit.todayFlex})`);
    await n.close();
  }

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(failed ? `\n${failed} FAILED` : '\nALL CALENDAR CHECKS PASSED');
  process.exit(failed ? 1 : 0);
})();
