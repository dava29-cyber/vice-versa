// The design system's measurable rules, on real screens of the demo (docs/design/system.md):
// type sizes on the scale, corner radii from the set, tap targets of 44 px, nothing off the edge of the
// phone, and readable text in the Day theme. Run on the screens that are already on the system:
//   SCREENS=phone,settings,map,chat LANGS=en,uk,ru THEMES=dark,light WIDTHS=320,390 node scripts/check-design.cjs
// SHEETS=1 checks the sheets and pages over the tabs instead (SHEETLIST=mission,composer,… picks some of them).
const { chromium } = require('playwright');
const BASE = process.env.BASE_URL || 'http://localhost:5173/?demo';
const list = (v, d) => (process.env[v] || d).split(',').map((x) => x.trim()).filter(Boolean);
const SCREENS = list('SCREENS', 'phone,settings,map,chat');
const LANGS = list('LANGS', 'en');
const THEMES = list('THEMES', 'dark,light');
const WIDTHS = list('WIDTHS', '390').map(Number);
const ROUTE = { phone: 'tab=phone', settings: 'tab=phone&settings', map: 'tab=map', chat: 'chat', jobs: 'tab=jobs', bank: 'tab=bank&bank=day', 'bank-month': 'tab=bank&bank=month', 'bank-bills': 'tab=bank&bank=bills', 'bank-goals': 'tab=bank&bank=goals', progress: 'tab=progress', v: 'tab=phone&v', 'v-home': 'tab=phone&v' };
// what the screen is, once it is ready
// a sheet: where to start, what to tap (in order), and the layer that is then the screen
const SHEET = {
  mission: { route: 'tab=jobs', steps: ['.job-row'], root: '.sheet' },
  composer: { route: 'tab=map', steps: ['.tab-plus'], root: '.composer' },
  'composer-form': { route: 'tab=map', steps: ['.tab-plus', '.cat-tile'], root: '.composer' },
  event: { route: 'tab=jobs&calendar', steps: ['.cal-day-head button'], root: '.sheet' },
  memories: { route: 'tab=phone', steps: ['.hub-tile[data-hub=memories]'], root: '.sheet' },
  memory: { route: 'tab=phone', steps: ['.hub-tile[data-hub=memories]', '.mem-row'], root: '.sheet' },
  decide: { route: 'tab=phone&decide', steps: [], root: '.sheet' },
  decision: { route: 'tab=phone&decide', steps: ['.decision-card'], root: '.sheet' },
  future: { route: 'tab=progress&future', steps: ['.future-card'], root: '.sheet' },
  activity: { route: 'tab=map&activity', steps: [], root: '.sheet' },
  notify: { route: 'tab=phone&settings', steps: ['.settings .notify-row'], root: '.settings' },
  rewards: { route: 'tab=phone', steps: ['.phone-rewards'], root: '.sheet' },
  places: { route: 'tab=phone', steps: ['.phone-places'], root: '.sheet' },
  confirm: { route: 'tab=phone', steps: ['.phone-rewards', '.shop-item .btn.good'], root: '.confirm' },
  career: { route: 'tab=progress', steps: ['.career-more'], root: '.sheet' },
  gift: { route: 'tab=progress', steps: ['.ach-whose .seg-btn >> nth=1', '.ach-gift-btn'], root: '.sheet' },
  'room-shop': { route: 'tab=map&safehouse', steps: ['.safehouse-bottom .btn.primary'], root: '.sheet' },
};
const SHEETS = process.env.SHEETS === '1' ? list('SHEETLIST', Object.keys(SHEET).join(',')) : [];
const READY = { phone: '.phone-screen', settings: '.settings', map: '.map-screen .hud-top', chat: '.chat .chat-list', jobs: '.screen', bank: '.bank-tabs', 'bank-month': '.bank-tabs', 'bank-bills': '.bank-tabs', 'bank-goals': '.bank-tabs', progress: '.screen', v: '.v-intro', 'v-home': '.v-home' };
// V (demo): the first meeting with nothing saved, and the conversation list once V is on, with a personal talk
const V_ON = JSON.stringify({ settings: { 'demo-david': { enabled: true, consent_at: '2026-12-17T12:00:00Z', history_days: 30, look: null } }, crew: null, agreed: [], threads: [{ id: 'th-1', kind: 'personal', owner: 'demo-david', crew_id: null, title: '', created_at: '2026-12-17T12:00:00Z', last_at: '2026-12-17T12:00:00Z' }], messages: [{ id: 'm-1', thread_id: 'th-1', role: 'user', author: 'demo-david', body: 'Ideas for a cheap evening together this weekend?', to_v: false, status: 'done', card: null, created_at: '2026-12-17T12:00:00Z' }], reminders: [] });
const PRE = { v: () => localStorage.removeItem('vv-v-demo'), 'v-home': (db) => localStorage.setItem('vv-v-demo', db) };

// the rules, run inside the page
function audit(rootSel) {
  const TYPE = [12, 14, 16, 20, 28, 40, 56];
  const RADII = [8, 12, 20];
  // not part of the app's own chrome: the map's drawing, art, the games, the cutscenes
  const EXEMPT = '.chart-plot, .maplibregl-canvas-container, .maplibregl-ctrl, .maplibregl-ctrl-attrib, canvas, .arcade, .ov, .intro, .recap, .mood, .safehouse-stage, .toasts';
  const MARKER = '.maplibregl-marker';
  const out = { type: [], radius: [], tap: [], overflow: [], contrast: [] };
  const vis = (e) => {
    const r = e.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return false;
    for (let x = e; x; x = x.parentElement) { const s = getComputedStyle(x); if (s.display === 'none' || s.visibility === 'hidden' || +s.opacity === 0) return false; }
    return true;
  };
  const name = (e) => {
    const c = typeof e.className === 'string' ? e.className.trim().split(/\s+/).slice(0, 3).join('.') : '';
    const p = e.parentElement && typeof e.parentElement.className === 'string' ? e.parentElement.className.trim().split(/\s+/)[0] : '';
    return `${p ? p + ' > ' : ''}${e.tagName.toLowerCase()}${c ? '.' + c : ''}`;
  };
  const text = (e) => [...e.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent.trim()).join(' ').trim();
  // a full-screen layer (the chat, settings) is the screen: what lies under it is not looked at
  const root = (rootSel && [...document.querySelectorAll(rootSel)].pop()) || document.querySelector('.chat, .settings') || document.querySelector('.app');
  const all = [...root.querySelectorAll('*')].filter((e) => !e.closest(EXEMPT) && vis(e));

  // type
  for (const e of all) {
    const t = text(e);
    if (!t || e.closest('.avatar')) continue; // an avatar's letter scales with the avatar
    const fs = parseFloat(getComputedStyle(e).fontSize);
    if (!TYPE.some((s) => Math.abs(s - fs) < 0.6)) out.type.push(`${name(e)} ${fs}px “${t.slice(0, 24)}”`);
  }
  // radii
  for (const e of all) {
    const s = getComputedStyle(e);
    const r = parseFloat(s.borderTopLeftRadius);
    if (!r) continue;
    const painted = s.backgroundColor !== 'rgba(0, 0, 0, 0)' || s.backgroundImage !== 'none' || parseFloat(s.borderTopWidth) > 0 || s.boxShadow !== 'none';
    if (!painted || s.borderTopLeftRadius.endsWith('%')) continue;
    const b = e.getBoundingClientRect();
    if (r >= Math.min(b.width, b.height) / 2 - 1) continue; // a pill or a circle
    if (!RADII.some((x) => Math.abs(x - r) < 0.6)) out.radius.push(`${name(e)} ${r}px`);
  }
  // tap targets (the hit area counts an absolutely placed ::after that reaches past the box)
  const taps = all.filter((e) => e.matches('button, a[href], input:not([type=hidden]):not([type=file]), select, textarea, [role=button], [role=switch], [role=tab], [role=radio]')
    && !e.closest(MARKER) && !e.disabled && !(e.matches('a') && e.closest('p')));
  for (const e of taps) {
    const b = e.getBoundingClientRect();
    let [w, h] = [b.width, b.height];
    const a = getComputedStyle(e, '::after');
    if (a.content !== 'none' && a.position === 'absolute') {
      w += Math.max(0, -parseFloat(a.left) || 0) + Math.max(0, -parseFloat(a.right) || 0);
      h += Math.max(0, -parseFloat(a.top) || 0) + Math.max(0, -parseFloat(a.bottom) || 0);
    }
    if (w < 43.5 || h < 43.5) out.tap.push(`${name(e)} ${Math.round(w)}×${Math.round(h)}`);
  }
  // nothing past the screen's edge (a strip that scrolls sideways may hold more)
  const W = innerWidth;
  for (const e of all) {
    if (e.closest(MARKER)) continue;
    const b = e.getBoundingClientRect();
    if (b.right <= W + 1 && b.left >= -1) continue;
    let scroller = false;
    for (let x = e.parentElement; x && !scroller; x = x.parentElement) { const ox = getComputedStyle(x).overflowX; if (ox === 'auto' || ox === 'scroll' || ox === 'hidden' || ox === 'clip') scroller = x.getBoundingClientRect().right <= W + 1; }
    if (!scroller) out.overflow.push(`${name(e)} ${Math.round(b.left)}…${Math.round(b.right)}`);
  }
  // readable text in Day: contrast against the first solid background behind it
  if (document.documentElement.dataset.theme === 'light') {
    // color-mix() computes to color(srgb r g b / a) with channels 0…1; rgb()/rgba() use 0…255
    const rgb = (c) => { const m = c.match(/[\d.]+/g); if (!m) return null; const v = m.map(Number); return c.startsWith('color(') ? [v[0] * 255, v[1] * 255, v[2] * 255, v[3] ?? 1] : v; };
    const lum = ([r, g, b]) => { const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
    const blend = (top, bottom) => { const a = top[3] ?? 1; return [0, 1, 2].map((i) => top[i] * a + bottom[i] * (1 - a)); };
    for (const e of all) {
      const t = text(e);
      const s = getComputedStyle(e);
      if (!t || !/[\p{L}\p{N}]/u.test(t) || s.color === 'rgba(0, 0, 0, 0)' || s.webkitTextFillColor === 'rgba(0, 0, 0, 0)' || e.closest('button:disabled, .disabled, [aria-disabled=true]')) continue;
      // stack the translucent backgrounds from the page up to the text; a picture or gradient behind it ends the check
      const layers = []; let solid = null;
      for (let x = e; x; x = x.parentElement) {
        const xs = getComputedStyle(x);
        if ((xs.backgroundImage !== 'none' && x !== document.body && !x.classList.contains('screen')) || x.classList.contains('map-screen')) { solid = 'image'; break; }
        const c = rgb(xs.backgroundColor);
        if (c && (c[3] ?? 1) > 0) { layers.push(c); if ((c[3] ?? 1) >= 0.99) { solid = c; break; } }
      }
      if (solid === 'image') continue;
      let bg = solid || rgb(getComputedStyle(document.body).backgroundColor);
      for (const l of layers.slice(0, solid ? -1 : undefined).reverse()) bg = blend(l, bg);
      const fg = blend(rgb(s.color), bg);
      const [a, b] = [lum(fg), lum(bg)];
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const big = parseFloat(s.fontSize) >= 24 || (parseFloat(s.fontSize) >= 18.6 && +s.fontWeight >= 700);
      if (ratio < (big ? 3 : 4.5)) out.contrast.push(`${name(e)} ${ratio.toFixed(2)} “${t.slice(0, 20)}”`);
    }
  }
  return out;
}

(async () => {
  const b = await chromium.launch();
  let bad = 0;
  for (const width of WIDTHS) for (const theme of THEMES) for (const lang of LANGS) {
    const ctx = await b.newContext({ viewport: { width, height: 700 }, isMobile: true, hasTouch: true, deviceScaleFactor: 1 });
    await ctx.addInitScript(([th, lg]) => { localStorage.setItem('vv-intro-seen', '1'); localStorage.setItem('vv-lang', lg); localStorage.setItem('vv-theme', th); }, [theme, lang]);
    const p = await ctx.newPage();
    const errs = [];
    p.on('pageerror', (e) => errs.push(e.message));
    for (const sc of SHEETS.length ? SHEETS : SCREENS) {
      const sh = SHEETS.length ? SHEET[sc] : null;
      if (!sh && PRE[sc]) { if (!p.url().startsWith('http')) await p.goto(BASE); await p.evaluate(PRE[sc], V_ON); }
      await p.goto(BASE + '&' + (sh ? sh.route : ROUTE[sc]) + '&lang=' + lang);
      await p.waitForTimeout(1200);
      for (let i = 0; i < 8 && await p.locator('.ov, .recap').first().isVisible().catch(() => false); i++) {
        const btn = p.locator('.ov .btn.primary, .recap .btn.primary').first();
        if (await btn.isVisible().catch(() => false)) await btn.click().catch(() => {}); else await p.locator('.ov').first().click({ position: { x: 10, y: 10 } }).catch(() => {});
        await p.waitForTimeout(500);
      }
      const tag = `${sh ? 'sheet ' : ''}${sc} ${lang} ${theme} ${width}px`;
      let ready;
      if (sh) {
        ready = true;
        for (const step of sh.steps) {
          const el = p.locator(step).first();
          if (!(await el.waitFor({ timeout: 15000 }).then(() => true).catch(() => false))) { ready = false; break; }
          await el.click(); await p.waitForTimeout(600);
        }
        ready = ready && await p.waitForSelector(sh.root, { timeout: 8000 }).then(() => true).catch(() => false);
        await p.waitForTimeout(500); // the sheet's rise
      } else ready = await p.waitForSelector(READY[sc], { timeout: 15000 }).then(() => true).catch(() => false);
      if (!ready) { console.log(`✗ ${tag}: did not open (${sh ? sh.steps.concat(sh.root).join(' → ') : READY[sc]})`); bad++; continue; }
      await p.waitForTimeout(sc === 'map' ? 2500 : 700);
      // the whole scroll of the screen: check at the top, then scrolled to the end
      const rootSel = sh ? sh.root : null;
      const r = await p.evaluate(audit, rootSel);
      await p.evaluate(() => document.querySelectorAll('.screen, .chat-list, .settings-body, .sheet, .composer-body, .v-scroll').forEach((e) => e.scrollTo(0, e.scrollHeight)));
      await p.waitForTimeout(300);
      const r2 = await p.evaluate(audit, rootSel);
      for (const k of Object.keys(r)) r[k] = [...new Set([...r[k], ...r2[k]])];
      const n = Object.values(r).reduce((a, x) => a + x.length, 0);
      if (!n) { console.log(`✓ ${tag}`); continue; }
      bad += n;
      console.log(`✗ ${tag}: ${n} issue(s)`);
      for (const [k, v] of Object.entries(r)) if (v.length) console.log(`   ${k}: ${v.slice(0, 12).join(' | ')}${v.length > 12 ? ` … +${v.length - 12}` : ''}`);
    }
    if (errs.length) { console.log('✗ page errors: ' + errs.join(' | ')); bad++; }
    await ctx.close();
  }
  await b.close();
  console.log(bad ? `\n${bad} DESIGN ISSUES` : '\nALL DESIGN CHECKS PASSED');
  process.exit(bad ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
