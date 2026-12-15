// Builds the app icons from the icon art (assets/icon/app-icon.png, a full-bleed square) with Playwright's
// Chromium: the PNG sizes the app and iPhone use, a maskable version with a safe margin for Android, the
// notification badge, and a rounded preview for the docs.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';

const art = 'data:image/png;base64,' + readFileSync('assets/icon/app-icon.png').toString('base64');
const font = 'data:font/woff2;base64,' + readFileSync('node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2').toString('base64');

mkdirSync('public/icons', { recursive: true });
mkdirSync('docs/img', { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent(`<style>@font-face{font-family:Anton;src:url(${font})}</style><img id="art" src="${art}">`);
await page.evaluate(() => Promise.all([document.fonts.load('62px Anton'), document.getElementById('art').decode()]));

// mode: 'full' (the art edge to edge), 'maskable' (art at 80% so Android's circle crop keeps both hearts;
// the margin continues the art's own edges, softened), 'rounded' (iPhone-style corners, for the docs)
async function render(size, mode, out) {
  const dataUrl = await page.evaluate(({ size, mode }) => {
    const img = document.getElementById('art');
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const g = c.getContext('2d');
    g.imageSmoothingQuality = 'high';
    const n = img.naturalWidth;
    if (mode === 'maskable') {
      const s = Math.round(size * 0.8), o = Math.round((size - s) / 2);
      // the margin continues the art's outermost pixels (a few px in, past any soft edge) outward
      const e = 4;
      g.drawImage(img, e, e, 1, n - 2 * e, 0, o, o, s);                 // left
      g.drawImage(img, n - 1 - e, e, 1, n - 2 * e, size - o, o, o, s);  // right
      g.drawImage(img, e, e, n - 2 * e, 1, o, 0, s, o);                 // top
      g.drawImage(img, e, n - 1 - e, n - 2 * e, 1, o, size - o, s, o);  // bottom
      g.drawImage(img, e, e, 1, 1, 0, 0, o, o);
      g.drawImage(img, n - 1 - e, e, 1, 1, size - o, 0, o, o);
      g.drawImage(img, e, n - 1 - e, 1, 1, 0, size - o, o, o);
      g.drawImage(img, n - 1 - e, n - 1 - e, 1, 1, size - o, size - o, o, o);
      g.drawImage(img, o, o, s, s);
    } else {
      if (mode === 'rounded') {
        const r = size * 0.2237;
        g.beginPath();
        g.roundRect(0, 0, size, size, r);
        g.clip();
      }
      g.drawImage(img, 0, 0, size, size);
    }
    return c.toDataURL('image/png');
  }, { size, mode });
  writeFileSync(out, Buffer.from(dataUrl.split(',')[1], 'base64'));
}

async function badge(out) {
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement('canvas');
    c.width = c.height = 96;
    const g = c.getContext('2d');
    g.fillStyle = '#fff';
    g.font = '62px Anton';
    g.textAlign = 'center';
    g.setTransform(1, 0, Math.tan((-10 * Math.PI) / 180), 1, 0, 0);
    g.fillText('VV', 48, 74);
    return c.toDataURL('image/png');
  });
  writeFileSync(out, Buffer.from(dataUrl.split(',')[1], 'base64'));
}

await render(512, 'full', 'public/icons/icon-512.png');
await render(192, 'full', 'public/icons/icon-192.png');
await render(180, 'full', 'public/icons/apple-touch-icon.png');
await render(512, 'maskable', 'public/icons/icon-maskable-512.png');
await render(512, 'rounded', 'docs/img/icon-preview.png');
await badge('public/icons/badge-96.png');
await browser.close();
console.log('icons written');
