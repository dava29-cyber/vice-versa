// The top of the Phone screen ("Needs you", today, next, our goal), in the demo, with both partners:
// the right counts for each of them, every row opens where the thing is done, and it updates when the partner acts.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };

(async () => {
  const b = await chromium.launch();
  // New York time, where the couple lives, on a fixed afternoon: the seeded deadline (in 1.5 h) is then still today.
  // (On the real clock it falls after midnight late in the evening, and the check failed then.)
  const ctx = await b.newContext({ ...devices['iPhone 13'], timezoneId: 'America/New_York' });
  await ctx.clock.setFixedTime(new Date('2026-12-17T15:00:00-05:00'));
  const errs = [];
  const david = await ctx.newPage();
  david.on('pageerror', (e) => errs.push(e.message));
  await david.goto(BASE);
  await david.evaluate(() => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', 'en'); });
  const aislinn = await ctx.newPage();
  aislinn.on('pageerror', (e) => errs.push(e.message));
  await aislinn.addInitScript(() => sessionStorage.setItem('vv-demo-player', 'demo-aislinn'));
  const skipRecap = async (p) => { const r = p.locator('.recap .btn.primary'); if (await r.isVisible({ timeout: 2500 }).catch(() => false)) await r.click(); };
  const phone = async (p) => { await p.goto(`${BASE}&tab=phone&lang=en`); await skipRecap(p); await p.waitForSelector('.today-plan', { timeout: 20000 }); };
  // past three, "Needs you" ends in "N more": open it to see them all
  const expand = async (p) => { if (await p.locator('.today-more').count()) await p.click('.today-more'); };
  const needs = async (p) => { await expand(p); return (await p.locator('.today-needs .today-row').allInnerTexts()).map((x) => x.replace(/\s+/g, ' ').trim()); };
  const back = async (p) => { await p.click('.tabbar .tab:has-text("Phone")'); await p.waitForSelector('.today-plan'); };

  await phone(david);
  await phone(aislinn);

  // ── each partner sees what is theirs to do ──
  const d = await needs(david);
  ok(d.some((x) => /1 mission offered to you/i.test(x)), 'David: the mission Aislinn offered him');
  ok(d.some((x) => /1 proof to check/i.test(x)), 'David: the proof he approves');
  ok(d.some((x) => /1 decision waits for you/i.test(x)), 'David: the decision where it is his turn');
  ok(d.some((x) => /to-do/i.test(x)), 'David: his to-dos for today');
  ok(d.findIndex((x) => /offered/i.test(x)) < d.findIndex((x) => /decision/i.test(x)), 'most pressing first');
  const a = await needs(aislinn);
  ok(!a.some((x) => /proof to check/i.test(x)) && !a.some((x) => /decision waits/i.test(x)), 'Aislinn: not David’s proof, not a decision she already answered');

  // ── today, next, our goal ──
  const day = (await david.locator('.today-day').innerText()).replace(/\s+/g, ' ');
  ok(/Supply Drop/.test(day) && /Deadline/i.test(day), 'today: the mission deadline');
  ok(/Daily challenges: 0 of 3/i.test(day), 'today: daily challenges, none done yet');
  ok(/Dinner at Carbone/.test(await david.locator('.today-next').innerText()), 'next: dinner on Friday');
  ok(/Two weeks in Japan/.test(await david.locator('.hub-tile[data-hub=future]').innerText()) && /\d+%/.test(await david.locator('.hub-tile[data-hub=future]').innerText()), 'our goal: the nearest one, with progress, on the Future tile');

  // ── every row opens where it is done ──
  await david.locator('.today-row.need-decide').click();
  await david.waitForSelector('.sheet-body.decide', { timeout: 5000 });
  ok(true, '“decision” opens the Decision Center');
  await david.keyboard.press('Escape'); await david.waitForTimeout(300);
  await expand(david);
  await david.locator('.today-row.need-tasks').click();
  await david.waitForSelector('.plan', { timeout: 5000 });
  ok(true, '“to-dos” opens the plan');
  await back(david);
  await expand(david);
  await david.locator('.today-row.need-offered').click();
  await david.waitForTimeout(400);
  ok(await david.evaluate(() => localStorage.getItem('vv-jobs-view')) === 'list' && !(await david.locator('.plan').count()), '“mission offered” opens the missions');
  await back(david);
  await david.locator('.today-dailies').click();
  await david.waitForSelector('.row-item.daily', { timeout: 5000 });
  ok(true, '“daily challenges” opens them');
  await back(david);
  await david.locator('.hub-tile[data-hub=future]').click();
  await david.waitForSelector('.future-card', { timeout: 5000 });
  ok(true, 'the goal opens Future');
  await back(david);
  await david.locator('.today-next').click();
  await david.waitForSelector('.calendar', { timeout: 5000 });
  ok(true, '“next” opens the calendar');
  await back(david);

  // ── live: Aislinn asks to decide something; David's count goes up without reloading ──
  await aislinn.goto(`${BASE}&tab=phone&decide&lang=en`); await skipRecap(aislinn);
  await aislinn.waitForSelector('.decide');
  await aislinn.click('.decide .btn.primary:has-text("New decision")');
  await aislinn.fill('.decide-edit input[data-autofocus]', 'Which movie tonight');
  await aislinn.click('.decide-edit .btn.block.primary');
  await aislinn.waitForSelector('.add-option');
  await expand(david);
  await david.waitForFunction(() => /2 decisions wait for you/i.test(document.querySelector('.today-needs')?.innerText ?? ''), null, { timeout: 10000 });
  ok(true, 'the partner’s new decision shows up on David’s phone at once');

  ok(errs.length === 0, 'no page errors' + (errs.length ? ': ' + errs.join(' | ') : ''));
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL OK');
  process.exit(failed ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
