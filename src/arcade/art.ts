/** Little voxel pictures of each game for the arcade menu, drawn with the safehouse's engine. */
import { Scene, render } from '../art/voxel';
import type { GameKind } from './types';

const E = { e: true } as const;

function sea(s: Scene) {
  s.box(0, 0, 0, 14, 10, 1, (x, y) => ((x * 3 + y * 5) % 7 === 0 ? '#3fb4e6' : (x + y) % 2 ? '#1d5f9e' : '#1a5591'));
  // the ship
  s.box(3, 4, 1, 8, 3, 1, '#4a4f6b');
  s.box(2, 5, 1, 1, 1, 1, '#4a4f6b');
  s.box(3, 4, 2, 8, 3, 1, (x) => (x % 2 ? '#8b90ab' : '#7a7f9a'));
  s.box(6, 5, 3, 3, 1, 2, '#c9cde0');
  s.set(7, 5, 5, '#ff5fa2', E);
  s.box(9, 5, 3, 1, 1, 1, '#2a2240');
  // a splash and a hit marker
  s.box(11, 1, 1, 1, 1, 2, '#e8f7ff'); s.set(12, 1, 1, '#bfe9ff');
  s.set(4, 5, 3, '#ffb36b', E); s.set(4, 5, 4, '#ffd166', E);
  s.light(4, 5, 4, '#ff8a3d', 4, 0.8, 0.6);
}

function pool(s: Scene) {
  s.box(0, 0, 0, 14, 9, 2, '#3b2216');
  s.box(0, 0, 2, 14, 9, 1, (x, y) => (x === 0 || x === 13 || y === 0 || y === 8 ? '#6a3c22' : '#1f9e6e'));
  for (const [x, y] of [[0, 0], [13, 0], [0, 8], [13, 8], [6, 0], [6, 8]]) s.set(x, y, 2, '#0b0814');
  const balls: [number, number, string][] = [[9, 4, '#ffd166'], [10, 3, '#ff4f9a'], [10, 5, '#2a2240'], [11, 2, '#5ea8ff'], [11, 4, '#ff8a3d'], [11, 6, '#7d55e0'], [4, 4, '#ffffff']];
  for (const [x, y, c] of balls) s.set(x, y, 3, c);
  s.box(1, 4, 3, 3, 1, 1, (x) => (x === 3 ? '#f1e0c0' : '#8a5a30'));
}

function skyline(s: Scene) {
  const cols = ['#ff5fa2', '#c45bd6', '#7d55e0', '#5a8cff', '#3fc9d6', '#5ef2c1', '#ffd166'];
  let x = 2, y = 2, w = 8, d = 8;
  for (let l = 0; l < 7; l++) {
    s.box(x, y, l * 2, w, d, 2, (vx, vy, vz, i, j, k) => (k === 1 && (i === w - 1 || j === d - 1) && (i + j) % 2 ? '#ffe9a8' : cols[l]), k0(l));
    if (l % 2) { x += 1; w -= 1; } else { y += 1; d -= 1; }
  }
  s.light(6, 6, 14, '#ff5fa2', 6, 0.5, 0.4);
}
const k0 = (l: number) => (l === 6 ? E : {});

const cache = new Map<GameKind, string>();
export function gameThumb(kind: GameKind): string {
  const hit = cache.get(kind);
  if (hit) return hit;
  const s = new Scene(16, 16);
  ({ sea, pool, skyline })[kind](s);
  const r = render(s, { T: 4, ambient: [0.9, 0.88, 1], shade: [1, 0.66, 0.82], ao: 0.3, rim: 0.16, pad: 2, lightOn: () => true });
  const url = r.canvas.toDataURL();
  cache.set(kind, url);
  return url;
}
