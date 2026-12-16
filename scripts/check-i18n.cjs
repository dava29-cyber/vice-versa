// Visual check of the translations in the demo: every main screen in each language at phone widths.
// Reports text that runs off the screen, text cut inside its box, and (for the ?lang=xx pseudo-language)
// visible words that never went through the dictionary. Screenshots land in $OUT (default: the temp folder).
//   node scripts/check-i18n.cjs                 # uk + ru + xx at 320 and 375 px
//   LANGS=ru WIDTHS=375 node scripts/check-i18n.cjs
const { chromium } = require('playwright');
const OUT = (process.env.OUT || require('os').tmpdir()) + '/';
const THEME = process.env.THEME || ''; // 'light' walks every screen by day
const ROOT = process.env.BASE_URL || 'http://localhost:5173/';
const LANGS = (process.env.LANGS || 'uk,ru,xx').split(',');
const WIDTHS = (process.env.WIDTHS || '320,375').split(',').map(Number);
const SHOTS = process.env.SHOTS !== '0';

// what is user content in the demo (names, mission titles…) and may stay English in any language
const USER_TEXT = /^(VICE|VERSA|XP|Vice|Versa|Demo|English|Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec|AM|PM)$/;

async function audit(p, lang) {
  return p.evaluate(({ lang, userText }) => {
    // everything the demo couple "wrote" (titles, names, notes) is user content: it lives in localStorage
    const typed = new Set();
    const collect = (v) => { if (typeof v === 'string') (v.match(/[A-Za-z][A-Za-z’']{2,}/g) || []).forEach((w) => typed.add(w)); else if (v && typeof v === 'object') Object.values(v).forEach(collect); };
    for (let i = 0; i < localStorage.length; i++) { try { collect(JSON.parse(localStorage.getItem(localStorage.key(i)))); } catch { /* not JSON */ } }
    const re = new RegExp(userText);
    const user = { test: (w) => re.test(w.replace(/^@\w+-?\w*:/, '')) || typed.has(w) };
    const W = innerWidth;
    // pseudo strings nest (a translated word inside a translated sentence): peel from the inside out
    const unwrap = (s) => { let prev; do { prev = s; s = s.replace(/⟦[^⟦⟧]*⟧/g, ' '); } while (s !== prev); return s.replace(/[⟦⟧]/g, ' '); };
    const out = { page: document.documentElement.scrollWidth > W + 1 ? document.documentElement.scrollWidth : 0, off: [], cut: [], raw: [] };
    const visible = (el) => { const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); return r.width > 0 && r.height > 0 && cs.visibility !== 'hidden' && cs.display !== 'none' && Number(cs.opacity) > 0.05; };
    // a row that is meant to scroll sideways (carousels, chip filters); a sheet that scrolls down is not one
    const scrollsX = (el) => { for (let e = el.parentElement; e; e = e.parentElement) if (e.matches('.room-shop-filter') || getComputedStyle(e).scrollSnapType.startsWith('x')) return true; return false; };
    // the nearest box that clips its content: text sticking out of it is hidden, even on a wide screen
    const clipOf = (el) => { for (let e = el.parentElement; e && e !== document.body; e = e.parentElement) { const cs = getComputedStyle(e); if (cs.overflowX !== 'visible') return e; } return null; };
    const label = (el) => (el.innerText || el.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 70);
    // only the top layer: an open sheet/dialog hides what is under it
    const layers = [...document.querySelectorAll('.sheet, .arcade, .safehouse, .ov, .confirm, [role=dialog]')].filter(visible);
    const root = layers.length ? layers[layers.length - 1] : document.body;
    for (const el of root.querySelectorAll('button, a, label, .hud, .label, .display, .seg-btn, .chip, .btn, .tab, h1, h2, h3, .section-title, .field-hint, .dim, span, div')) {
      if (!visible(el) || el.closest('canvas, .maplibregl-canvas-container, svg')) continue;
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      if (!hasText && !(el.matches('button, .btn, .seg-btn, .chip, .tab'))) continue;
      const r = el.getBoundingClientRect();
      const clip = clipOf(el); const cr = clip ? clip.getBoundingClientRect() : { left: 0, right: W, width: W };
      if (cr.width < 2) continue; // a label hidden on purpose (the safehouse's 3D captions)
      const right = Math.min(W, cr.right), left = Math.max(0, cr.left);
      if ((r.right > right + 1 || r.left < left - 1) && !scrollsX(el)) out.off.push(`${label(el)} [${Math.round(r.left)}..${Math.round(r.right)} of ${Math.round(left)}..${Math.round(right)}]`);
      const cs = getComputedStyle(el);
      if (hasText && cs.overflow !== 'visible' && el.scrollWidth > el.clientWidth + 2 && cs.textOverflow !== 'ellipsis') out.cut.push(`${label(el)} (${el.scrollWidth}>${el.clientWidth})`);
    }
    if (lang === 'xx') {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      for (let n = walker.nextNode(); n; n = walker.nextNode()) {
        const el = n.parentElement;
        if (!el || !visible(el) || el.closest('script, style, input, textarea, [contenteditable]')) continue;
        const rest = unwrap(n.textContent);
        for (const w of rest.match(/[A-Za-z][A-Za-z’']{2,}/g) || []) if (!user.test(w)) out.raw.push(w);
      }
      for (const el of root.querySelectorAll('[aria-label], [placeholder], [title]')) {
        for (const a of ['aria-label', 'placeholder', 'title']) {
          const v = el.getAttribute(a); if (!v) continue;
          const rest = unwrap(v);
          for (const w of rest.match(/[A-Za-z][A-Za-z’']{2,}/g) || []) if (!user.test(w)) out.raw.push(`@${a}:${w}`);
        }
      }
      out.raw = [...new Set(out.raw)];
    }
    out.off = [...new Set(out.off)]; out.cut = [...new Set(out.cut)];
    return out;
  }, { lang, userText: USER_TEXT.source });
}

(async () => {
  const b = await chromium.launch();
  const report = [];
  for (const lang of LANGS) for (const width of WIDTHS) {
    const p = await b.newPage({ viewport: { width, height: 740 }, deviceScaleFactor: 1 });
    const errs = [];
    p.on('pageerror', (e) => errs.push(String(e)));
    p.on('dialog', (d) => void d.dismiss());
    const url = `${ROOT}?demo&lang=${lang}`;
    console.error(`· ${lang} ${width}${THEME ? ' ' + THEME : ''}`);
    await p.goto(url);
    await p.evaluate((theme) => { localStorage.clear(); sessionStorage.clear(); localStorage.setItem('vv-intro-seen', '1'); if (theme) localStorage.setItem('vv-theme', theme); }, THEME);
    await p.goto(url);
    await p.waitForSelector('.tabbar', { timeout: 20000 });
    await p.waitForTimeout(900);
    const esc = async () => {
      if (await p.$('.composer')) await p.click('.composer .icon-btn');
      for (let i = 0; i < 3; i++) { await p.keyboard.press('Escape'); await p.waitForTimeout(150); }
    };
    const tab = async (i) => { await esc(); await p.locator('.tabbar .tab').nth(i).click(); await p.waitForTimeout(500); };
    const check = async (name) => {
      await p.waitForTimeout(350);
      const a = await audit(p, lang);
      report.push({ lang, width, name, ...a });
      if (SHOTS) await p.screenshot({ path: `${OUT}i18n-${THEME ? THEME + '-' : ''}${lang}-${width}-${name}.png`, fullPage: false });
    };
    if (await p.$('.recap')) { await check('recap'); await p.click('.recap .btn.primary'); }
    await check('map');
    await tab(1); await check('jobs');
    await p.locator('.job-row').first().click().catch(() => {}); await p.waitForTimeout(500); await check('mission');
    // the planner: the week, to-dos, lists and their sheets
    await tab(1); await p.locator('[role=tab]').nth(1).click(); await check('jobs-plan');
    const planTo = (y) => p.evaluate((y) => { const s = document.querySelector('.screen'); if (s) s.scrollTop = y; }, y);
    for (let i = 1; i <= 2; i++) { await planTo(Math.round(740 * 0.85 * i)); await check(`jobs-plan-${i}`); }
    await planTo(0); await p.locator('.todo-body').first().click().catch(() => {}); await p.waitForTimeout(400); await check('plan-todo');
    await esc(); await p.locator('.list-card').first().click().catch(() => {}); await p.waitForTimeout(400); await check('plan-list');
    await esc(); await p.locator('.plan .section-title .btn.ghost').last().click().catch(() => {}); await p.waitForTimeout(400); await check('plan-new-list');
    await esc(); await planTo(0);
    await p.locator('[role=tab]').nth(2).click(); await check('calendar');
    await p.locator('.cal-day-head .btn').first().click().catch(() => {}); await p.waitForTimeout(400); await check('plan');
    await esc(); await p.locator('.tab-plus').click(); await p.waitForTimeout(500); await check('composer');
    await tab(2); await check('bank');
    await p.locator('.btn.spent').first().click().catch(() => {}); await p.waitForTimeout(400); await check('bank-entry');
    // Finance 2.0: the month, bills and goals, and their sheets
    const bankTab = async (i) => { await esc(); await p.locator('.bank-tabs .seg-btn').nth(i).click(); await p.waitForTimeout(400); };
    const screenTo = (y) => p.evaluate((y) => { const s = document.querySelector('.screen'); if (s) s.scrollTop = y; }, y);
    await bankTab(1); await check('bank-month');
    for (let i = 1; i <= 3; i++) { await screenTo(Math.round(740 * 0.85 * i)); await check(`bank-month-${i}`); }
    await p.locator('.budget-row:not([disabled])').first().click().catch(() => {}); await p.waitForTimeout(400); await check('bank-budget');
    await esc(); await p.locator('.cats-btn').click().catch(() => {}); await p.waitForTimeout(400); await check('bank-categories');
    await bankTab(2); await screenTo(0); await check('bank-bills');
    for (let i = 1; i <= 3; i++) { await screenTo(Math.round(740 * 0.85 * i)); await check(`bank-bills-${i}`); }
    await screenTo(0);
    await p.locator('.due-actions .btn:not(.ghost)').first().click().catch(() => {}); await p.waitForTimeout(400); await check('bank-settle');
    await esc(); await p.locator('.btn.spent.grow').last().click().catch(() => {}); await p.waitForTimeout(400); await check('bank-bill-new');
    await bankTab(3); await screenTo(0); await check('bank-goals');
    for (let i = 1; i <= 2; i++) { await screenTo(Math.round(740 * 0.85 * i)); await check(`bank-goals-${i}`); }
    await p.locator('.goal-card .btn.block:not(.ghost)').first().click().catch(() => {}); await p.waitForTimeout(400); await check('bank-move');
    await esc(); await screenTo(0); await p.locator('.goal-head:not([disabled])').nth(1).click().catch(() => {}); await p.waitForTimeout(400); await check('bank-goal-edit');
    await esc(); await screenTo(0); await bankTab(0);
    await tab(3); await check('stats');
    await p.evaluate(() => { const s = document.querySelector('.screen'); if (s) s.scrollTop = 99999; }); await check('stats-bottom');
    // Future Together: the goals, one goal, its edit sheet
    await p.evaluate(() => { const s = document.querySelector('.screen'); if (s) s.scrollTop = 0; });
    await p.locator('.view-switch [role=tab]').nth(1).click(); await check('future');
    await p.locator('.future-card').first().click().catch(() => {}); await p.waitForTimeout(400); await check('future-goal');
    await p.locator('.future-sheet .icon-btn').click().catch(() => {}); await p.waitForTimeout(400); await check('future-edit');
    await esc(); await p.locator('.view-switch [role=tab]').nth(0).click();
    await tab(4); await check('phone');
    const scrollTo = (y) => p.evaluate((y) => { const s = document.querySelector('.screen'); if (s) s.scrollTop = y; scrollTo(0, y); }, y);
    for (let i = 1; i <= 4; i++) { await scrollTo(Math.round(740 * 0.85 * i)); await check(`phone-${i}`); }
    await scrollTo(0);
    await p.locator('.phone-gear').click(); await p.waitForTimeout(400); await check('settings');
    await p.locator('.privacy-row').click(); await p.waitForTimeout(500); await check('privacy');
    const sheetTo = (y) => p.evaluate((y) => { const el = document.querySelector('.privacy')?.closest('.sheet'); if (el) el.scrollTop = y; document.querySelector('.privacy')?.parentElement?.scrollTo?.(0, y); }, y);
    for (let i = 1; i <= 2; i++) { await sheetTo(Math.round(740 * 0.8 * i)); await check(`privacy-${i}`); }
    await esc();
    await esc(); // and Settings
    // the feed (a date invitation and its answer buttons) and the notification settings
    await scrollTo(0);
    await p.locator('.bell:visible').first().click(); await p.waitForTimeout(600); await check('activity');
    await p.locator('.invite-no').first().click().catch(() => {}); await p.waitForTimeout(200); await check('activity-no');
    await p.locator('.act-settings').click(); await p.waitForTimeout(500); await check('notify-settings');
    await p.evaluate(() => { const el = document.querySelector('.notify-settings')?.closest('.sheet'); if (el) el.scrollTop = 99999; }); await check('notify-settings-2');
    await esc(); await esc();
    await scrollTo(0);
    // Decision Center: the list, a decision, a private answer, both answers side by side, a decided one
    await p.locator('.hub-tile[data-hub=decide]').click(); await p.waitForTimeout(500); await check('decide-list');
    await p.locator('.decision-card').first().click(); await p.waitForTimeout(400); await check('decide-detail');
    await p.locator('.decide-private .btn').click().catch(() => {}); await p.waitForTimeout(400); await check('decide-answer');
    for (const seg of await p.locator('.score-seg').all()) await seg.locator('.seg-btn').nth(3).click();
    await p.locator('.sheet-actions .btn.primary').click().catch(() => {}); await p.waitForTimeout(600); await check('decide-both');
    await p.locator('.decide-back').click().catch(() => {}); await p.locator('.decide .done-goals summary').click().catch(() => {});
    await p.locator('.decision-card.st-decided').first().click().catch(() => {}); await p.waitForTimeout(400); await check('decide-decided');
    await esc(); await scrollTo(0);
    await p.locator('.hub-tile[data-hub=memories]').click(); await p.waitForTimeout(600); await check('memories');
    await p.locator('.mem-filters .chip').nth(1).click(); await p.waitForTimeout(300); await check('memories-photos');
    await p.locator('.mem-filters .chip').nth(0).click();
    await p.locator('.mem-tabs .seg-btn').nth(1).click(); await p.waitForTimeout(300); await check('memories-places');
    await p.locator('.mem-tabs .seg-btn').nth(0).click();
    await p.locator('.mem-row.k-trip').first().click(); await p.waitForTimeout(500); await check('memories-item');
    await p.locator('.mem-actions .btn').nth(1).click().catch(() => {}); await p.waitForTimeout(400); await check('memories-edit');
    await p.locator('.mem-edit .decide-back').click().catch(() => {}); await p.locator('.mem-item .decide-back').click().catch(() => {});
    await p.locator('.mem-row.is-milestone').first().click().catch(() => {}); await p.waitForTimeout(400); await check('memories-milestone');
    await esc(); await scrollTo(0);
    await p.locator('.hub-tile[data-hub=safehouse]').click(); await p.waitForTimeout(1200); await check('safehouse');
    await esc(); await tab(4);
    await p.locator('.hub-tile[data-hub=arcade]').click(); await p.waitForTimeout(1200); await check('arcade');
    for (const g of ['sea', 'pool', 'skyline']) {
      await p.locator(`.cabinet-${g} .btn.primary`).first().click(); await p.waitForTimeout(1000); await check(`game-${g}`);
      await p.locator('.arcade-top .icon-btn').first().click(); await p.waitForTimeout(500);
    }
    await esc();
    await esc();
    report.push({ lang, width, name: 'errors', page: 0, off: [], cut: [], raw: errs });
    await p.close();
  }
  await b.close();
  let bad = 0;
  for (const r of report) {
    const items = [...(r.page ? [`page is ${r.page}px wide`] : []), ...r.off.map((x) => 'off-screen: ' + x), ...r.cut.map((x) => 'cut: ' + x), ...r.raw.map((x) => (r.name === 'errors' ? 'error: ' : 'untranslated? ') + x)];
    if (!items.length) continue;
    bad++;
    console.log(`\n── ${r.lang} ${r.width}px ${r.name}`);
    for (const i of items) console.log('  ' + i);
  }
  console.log(bad ? `\n${bad} screen(s) to look at` : '\nALL I18N SCREENS CLEAN');
})();
