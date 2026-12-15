// Renders the app icons (PNG) from inline SVG with Playwright's Chromium.
import { createRequire } from 'node:module';
const { chromium } = createRequire(import.meta.url)('playwright');
import { mkdirSync, readFileSync } from 'node:fs';

const icon = (rounded) => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1a0833"/><stop offset=".55" stop-color="#5a1050"/><stop offset="1" stop-color="#ff4e7a"/>
    </linearGradient>
    <linearGradient id="sun" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffd23f"/><stop offset="1" stop-color="#ff2e88"/>
    </linearGradient>
    <linearGradient id="txt" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ff2e88"/><stop offset=".6" stop-color="#ff8a3d"/><stop offset="1" stop-color="#ffd23f"/>
    </linearGradient>
    <clipPath id="sunclip"><rect x="0" y="0" width="512" height="330"/></clipPath>
  </defs>
  <rect width="512" height="512" rx="${rounded ? 110 : 0}" fill="url(#sky)"/>
  <g clip-path="url(#sunclip)">
    <circle cx="256" cy="300" r="150" fill="url(#sun)"/>
    ${[0,1,2,3,4,5].map(i=>`<rect x="0" y="${232+i*18}" width="512" height="${4+i*2}" fill="#5a1050"/>`).join('')}
  </g>
  <path d="M0 330 L40 330 L40 270 L80 270 L80 300 L120 300 L120 230 L150 230 L150 310 L200 310 L200 255 L230 255 L230 200 L250 200 L250 255 L290 255 L290 290 L330 290 L330 240 L370 240 L370 300 L410 300 L410 262 L450 262 L450 320 L512 320 L512 512 L0 512 Z" fill="#0b0618"/>
  <g transform="translate(256 430) skewX(-10) rotate(-5)">
    <text x="0" y="-8" text-anchor="middle" font-family="Anton" font-size="150" fill="#fff" style="paint-order:stroke" stroke="#ff2e88" stroke-width="6">VV</text>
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
