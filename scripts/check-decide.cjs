// Decision Center end to end, in the demo, with both partners on their own phone (two pages that sync):
// a new decision with options and costs, a private answer the partner cannot see, both answers shown only once
// both are in (and then fixed), the comparison, the final call, and the seeded decision where it's David's turn.
const { chromium, devices } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
let failed = 0;
const ok = (c, label) => { console.log((c ? '✓ ' : '✗ ') + label); if (!c) failed++; };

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
  const open = async (p) => { await p.goto(`${BASE}&tab=phone&decide&lang=en`); await skipRecap(p); await p.waitForSelector('.decide', { timeout: 20000 }); };
  const db = (p) => p.evaluate(() => JSON.parse(localStorage.getItem('vv-demo-db-v3')));
  // what the app itself holds for this phone (the demo hands out answers the way the server does)
  const held = (p) => p.evaluate(async () => {
    const raw = JSON.parse(localStorage.getItem('vv-demo-db-v3'));
    const me = sessionStorage.getItem('vv-demo-player') ?? 'demo-david';
    const shown = (a) => a.user_id === me || (raw.decisions.find((d) => d.id === a.decision_id)?.answered.length ?? 0) >= 2;
    return raw.decisionAnswers.filter(shown).map((a) => ({ user: a.user_id, decision: a.decision_id }));
  });
  const card = (p, title) => p.locator('.decision-card', { hasText: title }).first();

  await open(david);
  await open(aislinn);
  ok(await david.locator('.hub-tile[data-hub=decide] .hub-badge').innerText() === '1', 'the phone card says one decision is waiting on David');
  ok(/Aislinn has answered\. Your turn/i.test(await card(david, 'Where to spend New Year’s').innerText()), 'the seeded decision: Aislinn has answered, David’s turn');
  const nye = (await db(david)).decisions.find((d) => d.title === 'Where to spend New Year’s');
  ok(!(await held(david)).some((a) => a.decision === nye.id && a.user === 'demo-aislinn'), '…and her answer is not on David’s phone');
  ok(!/Just us, somewhere quiet/.test(await david.locator('.decide').innerText()), '…nor on screen');

  // ── Aislinn starts a decision with three options and costs; David's phone shows it ──
  await aislinn.click('.decide .btn.primary:has-text("New decision")');
  await aislinn.fill('.decide-edit input[data-autofocus]', 'Which couch');
  await aislinn.fill('.decide-edit textarea', 'The old one is falling apart.');
  await aislinn.click('.decide-edit .btn.block.primary');
  await aislinn.waitForSelector('.add-option');
  const addOption = async (p, title, cost) => {
    await p.fill('.add-option input:not([inputmode])', title);
    if (cost != null) await p.fill('.add-option input[inputmode="decimal"]', String(cost));
    await p.click('.add-option .btn.primary');
    await p.waitForTimeout(300);
  };
  await addOption(aislinn, 'Green velvet', 1400);
  await addOption(aislinn, 'Grey sectional', 2100);
  await addOption(aislinn, 'Thrifted leather', 350);
  let w = await db(aislinn);
  const couch = w.decisions.find((d) => d.title === 'Which couch');
  const opts = w.decisionOptions.filter((o) => o.decision_id === couch.id);
  ok(couch && couch.created_by === 'demo-aislinn' && couch.answered.length === 0, 'the decision is saved, nobody has answered');
  ok(opts.length === 3 && opts.find((o) => o.title === 'Grey sectional').cost === 2100, 'three options with their costs');
  await david.bringToFront();
  await david.waitForTimeout(800);
  ok(await card(david, 'Which couch').isVisible(), 'David sees the new decision');
  await card(david, 'Which couch').click();
  await addOption(david, 'Keep the old one', 0);
  ok((await db(david)).decisionOptions.filter((o) => o.decision_id === couch.id).length === 4, 'David adds an option of his own');

  // ── David answers privately; Aislinn sees that he answered, not what ──
  const rate = async (p, scores) => {
    for (const [title, v] of Object.entries(scores)) {
      await p.locator('.rate-card', { hasText: title }).locator('.seg-btn').nth(v - 1).click();
    }
  };
  await david.click('.decide-private .btn');
  await david.waitForSelector('.rate-card');
  await rate(david, { 'Green velvet': 5, 'Grey sectional': 2, 'Thrifted leather': 1, 'Keep the old one': 3 });
  await david.fill('.decide .field input[placeholder^="e.g. A short"]', 'Something we can nap on');
  await david.fill('.decide .field input[inputmode="decimal"]', '1800');
  await david.click('.sheet-actions .btn.ghost'); // a draft first
  await david.waitForTimeout(400);
  w = await db(david);
  let mine = w.decisionAnswers.find((a) => a.decision_id === couch.id && a.user_id === 'demo-david');
  ok(mine && !mine.submitted_at && w.decisions.find((d) => d.id === couch.id).answered.length === 0, 'a draft is saved, and is not an answer yet');
  ok((await david.locator('.decide-private').innerText()).includes('Draft saved'), 'David sees his draft is private');
  await david.click('.decide-private .btn');
  await david.click('.sheet-actions .btn.primary');
  await david.waitForTimeout(500);
  w = await db(david);
  mine = w.decisionAnswers.find((a) => a.decision_id === couch.id && a.user_id === 'demo-david');
  ok(!!mine.submitted_at && mine.max_cost === 1800 && mine.scores[opts.find((o) => o.title === 'Green velvet').id] === 5, 'sent, with his scores and budget');
  ok((await david.locator('.decide-private').innerText()).includes('Nothing is shown until Aislinn answers too'), 'David waits for Aislinn');

  await aislinn.bringToFront();
  await aislinn.waitForTimeout(800);
  ok(!(await held(aislinn)).some((a) => a.decision === couch.id && a.user === 'demo-david'), 'Aislinn’s phone does not hold David’s answer');
  ok(/David has answered/i.test(await aislinn.locator('.decide').innerText()), '…but shows that he has answered');
  ok(!/Something we can nap on/.test(await aislinn.locator('.decide').innerText()), '…and nothing of what he said');

  // ── Aislinn answers; both see both, side by side ──
  await aislinn.click('.decide-private .btn');
  await aislinn.waitForSelector('.rate-card');
  await rate(aislinn, { 'Green velvet': 4, 'Grey sectional': 5, 'Thrifted leather': 2, 'Keep the old one': 1 });
  await aislinn.fill('.decide .field input[inputmode="decimal"]', '1500');
  await aislinn.click('.sheet-actions .btn.primary');
  await aislinn.waitForTimeout(600);
  ok((await db(aislinn)).decisions.find((d) => d.id === couch.id).answered.length === 2, 'both answers are in');
  const top = aislinn.locator('.option-card').first();
  ok((await top.innerText()).includes('Green velvet') && (await top.getAttribute('class')).includes('together'), 'the one you both like comes first, marked');
  ok(/over budget: you/i.test(await aislinn.locator('.option-card', { hasText: 'Grey sectional' }).innerText()), 'the sectional is over her budget');
  ok(/see this differently/i.test(await aislinn.locator('.option-card', { hasText: 'Grey sectional' }).innerText()), '…and they see it differently');
  ok((await aislinn.locator('.answers-grid').innerText()).includes('Something we can nap on'), 'she now sees what David said');
  await david.bringToFront();
  await david.waitForTimeout(800);
  ok(await david.locator('.option-card .score-chip', { hasText: 'Aislinn' }).count() === 4, 'David sees her scores too');
  ok(await david.locator('.decide-private').count() === 0 && await david.locator('.add-option').count() === 0, 'answers and options are now fixed');

  // ── the final call ──
  await david.click('.decide .level-card:has-text("Green velvet")');
  await david.fill('.decide .field input[placeholder^="e.g. Queens"]', 'Green velvet, in the spring sale');
  await david.click('.decide .btn.primary.block:has-text("Decide")');
  await david.waitForTimeout(500);
  w = await db(david);
  const done = w.decisions.find((d) => d.id === couch.id);
  ok(done.decided_by === 'demo-david' && !!done.decided_at && done.final_option_id === opts.find((o) => o.title === 'Green velvet').id, 'decided: Green velvet, by David');
  ok((await david.locator('.decision-final').innerText()).includes('in the spring sale'), 'the decision shows what you agreed');
  await aislinn.bringToFront();
  await aislinn.waitForTimeout(800);
  ok(await aislinn.locator('.decision-final', { hasText: 'Green velvet' }).count() === 1, 'Aislinn sees the call');

  // ── the seeded decision: David answers; her answer appears only now ──
  await david.bringToFront();
  await david.click('.decide-back');
  await card(david, 'Where to spend New Year’s').click();
  await david.click('.decide-private .btn');
  await rate(david, { 'House party at Maya’s': 4, 'Cabin upstate': 3, 'Times Square ball drop': 2, 'Dinner, then home by midnight': 5 });
  await david.click('.sheet-actions .btn.primary');
  await david.waitForTimeout(500);
  ok((await david.locator('.answers-grid').innerText()).includes('Just us, somewhere quiet'), 'once David answers, Aislinn’s answer shows');

  ok(errs.length === 0, `no page errors ${errs.join(' | ')}`);
  await b.close();
  console.log(failed ? `${failed} FAILED` : 'ALL OK');
  process.exit(failed ? 1 : 0);
})();
