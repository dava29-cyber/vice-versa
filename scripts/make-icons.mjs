// Renders the app icons (PNG) from inline SVG with Playwright's Chromium.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync, readFileSync } from 'node:fs';

const icon = (rounded) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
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
  <circle cx="256" cy="300" r="210" fill="url(#sun)"/>
  <path fill="url(#city)" d="M0 400 L26 400 L26 350 L50 350 L50 372 L72 372 L72 320 L96 320 L96 360 L116 360 L116 300 L126 300 L126 270 L131 270 L131 196 L136 270 L141 270 L141 300 L152 300 L152 352 L176 352 L176 332 L198 332 L198 372 L226 372 L226 330 L246 330 L246 380 L272 380 L272 314 L286 314 L286 286 L296 286 L296 252 L301 236 L306 252 L306 286 L316 286 L316 314 L330 314 L330 360 L356 360 L356 336 L378 336 L378 370 L404 370 L404 318 L428 318 L428 350 L456 350 L456 384 L486 384 L486 344 L512 344 L512 512 L0 512 Z"/>
  <g transform="translate(256 470) rotate(-4)">
    <text x="0" y="0" text-anchor="middle" font-family="Anton" font-size="120" fill="#fff" letter-spacing="4" style="filter:drop-shadow(0 6px 18px rgba(255,111,177,.8))">VV</text>
  </g>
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
