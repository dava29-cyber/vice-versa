// Renders the app icons (PNG) from inline SVG with Playwright's Chromium.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync, readFileSync } from 'node:fs';

// The heart: 16×12 pixel grid, split down the middle into two halves (you and me).
// The left half sits a little higher, the right a little lower, with a dashed
// GPS-style path running between them.
const HEART = [
  '..####....####..',
  '.######..######.',
  '################',
  '################',
  '################',
  '.##############.',
  '..############..',
  '...##########...',
  '....########....',
  '.....######.....',
  '......####......',
  '.......##.......',
];
const U = 16; // one pixel of the heart, in icon px

function half(cols, ox, oy) {
  const on = (x, y) => y >= 0 && y < HEART.length && cols.includes(x) && HEART[y][x] === '#';
  const out = [];
  // dark outline: every empty cell touching a filled one (8 neighbours), including the cut edge
  for (let y = -1; y <= HEART.length; y++) {
    for (let x = cols[0] - 1; x <= cols[cols.length - 1] + 1; x++) {
      if (on(x, y)) continue;
      let near = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (on(x + dx, y + dy)) near = true;
      if (near) out.push(`<rect x="${ox + x * U}" y="${oy + y * U}" width="${U}" height="${U}" fill="#1a0b2e"/>`);
    }
  }
  for (let y = 0; y < HEART.length; y++) {
    for (const x of cols) {
      if (!on(x, y)) continue;
      // shading: highlight top-left, shadow along the bottom-right edge
      let fill = '#ff3d7f';
      if (!on(x + 1, y + 1) || !on(x, y + 1)) fill = '#c41e5c';
      if ((y <= 2 && (x === 2 || x === 3 || x === 10 || x === 11) && y >= 1) || (y === 2 && x === 1)) fill = '#ffb3cf';
      if (y === 1 && (x === 4 || x === 12)) fill = '#ff7aa8';
      out.push(`<rect x="${ox + x * U}" y="${oy + y * U}" width="${U}" height="${U}" fill="${fill}"/>`);
    }
  }
  return out.join('');
}

function heart() {
  const gap = 3.6 * U, lift = 1.3 * U;
  const w = 16 * U + gap, h = 12 * U;
  const ox = (512 - w) / 2, oy = (512 - h) / 2 - 18;
  const left = half([0, 1, 2, 3, 4, 5, 6, 7], ox, oy - lift);
  const right = half([8, 9, 10, 11, 12, 13, 14, 15], ox + gap, oy + lift);
  // the path: square dashes down the gap, from above the left half to below the right one
  const cx = ox + 8 * U + gap / 2, dash = U * 0.9;
  const dashes = [];
  for (let y = oy - lift - 3 * U; y < oy + h + lift + 2.5 * U; y += dash * 2) {
    dashes.push(`<rect x="${cx - dash / 2}" y="${y}" width="${dash}" height="${dash}" fill="#fff3c4"/>`);
  }
  return `<g style="filter:drop-shadow(0 0 14px rgba(255,111,177,.75))">${left}${right}</g>
  <g style="filter:drop-shadow(0 0 6px rgba(255,214,122,.9))">${dashes.join('')}</g>`;
}

const icon = (rounded) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" shape-rendering="crispEdges">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#2b1856"/><stop offset=".4" stop-color="#6b2c7a"/><stop offset=".72" stop-color="#e8628f"/><stop offset="1" stop-color="#ffb27a"/>
    </linearGradient>
    <radialGradient id="sun" cx=".5" cy=".5" r=".5">
      <stop offset="0" stop-color="#fff3c4"/><stop offset=".35" stop-color="#ffd47a"/><stop offset=".7" stop-color="#ff9a8b" stop-opacity=".8"/><stop offset="1" stop-color="#ff6fb1" stop-opacity="0"/>
    </radialGradient>
    <linearGradient id="city" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a1748"/><stop offset="1" stop-color="#130c26"/></linearGradient>
  </defs>
  <rect width="512" height="512" rx="${rounded ? 110 : 0}" fill="url(#sky)"/>
  <circle cx="256" cy="330" r="200" fill="url(#sun)" opacity=".75"/>
  <path fill="url(#city)" opacity=".9" d="M0 452 L26 452 L26 420 L50 420 L50 436 L72 436 L72 404 L96 404 L96 428 L116 428 L116 396 L131 396 L131 360 L136 396 L141 396 L152 396 L152 424 L176 424 L176 412 L198 412 L198 436 L226 436 L226 414 L246 414 L246 440 L272 440 L272 404 L286 404 L286 388 L301 372 L316 388 L316 404 L330 404 L330 428 L356 428 L356 414 L378 414 L378 434 L404 434 L404 406 L428 406 L428 424 L456 424 L456 444 L486 444 L486 420 L512 420 L512 512 L0 512 Z"/>
  ${heart()}
</svg>`;

const badge = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 96" width="96" height="96"><text x="48" y="74" text-anchor="middle" font-family="Anton" font-size="62" fill="#fff" transform="skewX(-10)">VV</text></svg>`;

mkdirSync('public/icons', { recursive: true });
const browser = await chromium.launch();
const page = await browser.newPage();
const font = 'node_modules/@fontsource/anton/files/anton-latin-400-normal.woff2';
const css = `<style>@font-face{font-family:Anton;src:url(data:font/woff2;base64,${readFileSync(font).toString('base64')})}html,body{margin:0;background:transparent}</style>`;
async function shot(svg, size, out) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`${css}<div style="width:${size}px;height:${size}px">${svg.replace(/width="\d+" height="\d+"/, `width="${size}" height="${size}"`)}</div>`);
  await page.evaluate(() => document.fonts.ready);
  await page.waitForTimeout(150);
  await page.screenshot({ path: out, omitBackground: true });
}
await shot(icon(false), 512, 'public/icons/icon-512.png');
await shot(icon(false), 192, 'public/icons/icon-192.png');
await shot(icon(false), 180, 'public/icons/apple-touch-icon.png');
await shot(badge, 96, 'public/icons/badge-96.png');
await shot(icon(true), 512, 'docs/img/icon-preview.png');
await browser.close();
console.log('icons written');
