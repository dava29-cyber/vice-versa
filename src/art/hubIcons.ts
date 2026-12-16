/** The Phone hub's icons: six little voxel scenes drawn with the safehouse engine, one family. Each one sits on
 *  the same 12×12 night tile, holds one subject and one coloured neon light, and is cached as a picture. */
import { Scene, render } from './voxel';

export type HubKind = 'safehouse' | 'arcade' | 'memories' | 'decide' | 'planner' | 'future';
export const HUB_KINDS: HubKind[] = ['safehouse', 'arcade', 'memories', 'decide', 'planner', 'future'];

const E = { e: true } as const;
const N = 12;

/** the shared base: a dark street tile with a lit kerb */
function tile(s: Scene, kerb: string) {
  s.box(0, 0, 0, N, N, 1, (x, y) => (x === N - 1 || y === N - 1 ? kerb : (x + y) % 5 === 0 ? '#2e2357' : '#251c4a'));
  for (let i = 1; i < N - 1; i += 3) { s.set(i, N - 1, 0, kerb, E); s.set(N - 1, i, 0, kerb, E); }
}

function safehouse(s: Scene) {
  tile(s, '#ff6fb1');
  const [x0, y0, w, d, h] = [3, 2, 6, 7, 9];
  s.box(x0, y0, 1, w, d, h, (x, y, z, i, j, l) => {
    const face = i === w - 1 || j === d - 1;
    if (!face || l === 0 || l === h - 1) return l === h - 1 ? '#2a1f4d' : '#463774';
    // windows on the two faces we see: a lit grid with a few dark ones
    const col = i === w - 1 ? j : i;
    const lit = (col % 2 === 1) && (l % 2 === 0) && (col * 7 + l * 3) % 5 !== 0;
    return lit ? '#ffd47a' : (col % 2 === 1 && l % 2 === 0 ? '#1c1538' : '#4d3d80');
  });
  // the lit windows glow
  for (let l = 2; l < h - 1; l += 2) for (let j = 1; j < d; j += 2) if ((j * 7 + l * 3) % 5 !== 0) s.set(x0 + w - 1, y0 + j, 1 + l, '#ffd47a', E);
  // a pink neon sign down the corner, and a teal door
  for (let z = 4; z < 9; z++) s.set(x0 + w, y0 + d - 2, z, '#ff6fb1', E);
  s.box(x0 + 2, y0 + d - 1, 1, 2, 1, 2, '#5ef2e6', E);
  s.box(x0, y0, h + 1, w, d, 1, '#2a1f4d');
  s.box(x0 + 1, y0 + 1, h + 2, 2, 2, 1, '#3a2d63');
  s.light(x0 + w + 1, y0 + d - 2, 6, '#ff6fb1', 5, 0.7, 0.55, 'neon');
}

function arcade(s: Scene) {
  tile(s, '#5ef2e6');
  const [x0, y0] = [3, 3];
  // a chunky cabinet seen from its front corner: body, marquee, screen, control deck, stripes
  s.box(x0, y0, 1, 6, 5, 10, (x, y, z, i, j, l) => (i === 5 && l > 1 && l < 9 && l % 3 === 1 ? '#ff6fb1' : j < 4 ? '#3a2370' : '#45297f'));
  s.box(x0, y0 + 4, 9, 5, 1, 2, '#ffd47a', E);              // marquee
  s.box(x0 + 1, y0 + 4, 5, 4, 1, 3, (x, y, z) => ((x + z) % 3 === 0 ? '#bffcf6' : '#5ef2e6'), E); // screen
  s.box(x0, y0 + 5, 3, 5, 2, 1, '#2a1a55');                 // deck
  s.set(x0 + 1, y0 + 6, 4, '#ff6fb1', E); s.set(x0 + 3, y0 + 6, 4, '#ffd47a', E); s.set(x0 + 4, y0 + 6, 4, '#5ef2e6', E);
  s.box(x0, y0 + 5, 1, 5, 1, 2, '#2a1a55');
  s.light(x0 + 3, y0 + 7, 6, '#5ef2e6', 6, 0.8, 0.6, 'screen');
}

function memories(s: Scene) {
  tile(s, '#ffa26b');
  // three photos lying on the tile, each a little higher and shifted: the top one shows a sunset
  const frame = (x: number, y: number, z: number) => s.box(x, y, z, 7, 8, 1, '#f5eefc');
  frame(1, 3, 1); frame(2, 2, 2); frame(4, 1, 3);
  const sky = ['#ffd47a', '#ffb070', '#ff8e9a', '#ff6fb1', '#c45bd6', '#7d55e0'];
  for (let i = 0; i < 5; i++) for (let j = 0; j < 6; j++) {
    const towers = (i === 1 && j < 3) || (i === 3 && j < 4) || (i === 4 && j < 2);
    s.set(5 + i, 2 + (5 - j), 4, towers ? '#241a44' : sky[j], towers ? {} : E);
  }
  s.set(7, 5, 4, '#fff4c2', E); // the sun
  s.light(7, 4, 6, '#ffa26b', 5, 0.6, 0.5, 'sky');
}

function decide(s: Scene) {
  tile(s, '#ffd47a');
  const gold = '#ffd47a', deep = '#c98a1a';
  // the stand
  s.box(4, 4, 1, 4, 4, 1, deep);
  s.box(5, 5, 2, 2, 2, 7, gold);
  s.set(5, 5, 9, '#fff4c2', E); s.set(6, 6, 9, '#fff4c2', E);
  // the beam, tipped: the left pan lower than the right
  for (let i = 0; i < 10; i++) s.set(1 + i, 5, 8 + (i < 5 ? 0 : 1), i % 2 ? gold : deep);
  // the chains and pans
  s.box(1, 4, 5, 1, 1, 3, '#b7a3e6'); s.box(10, 4, 6, 1, 1, 3, '#b7a3e6');
  s.box(0, 3, 4, 3, 3, 1, gold); s.box(9, 3, 5, 3, 3, 1, gold);
  s.set(1, 4, 5, '#ff6fb1', E); // a heart on one side
  s.set(10, 4, 6, '#5ef2e6', E); // a spark on the other
  s.light(6, 6, 10, '#ffd47a', 6, 0.7, 0.55, 'lamp');
}

function planner(s: Scene) {
  tile(s, '#b99bff');
  // a clipboard standing up, facing us: the board, a calendar page with a pink header, a gold "today", the clip
  const [x0, y0] = [2, 7];
  s.box(x0, y0, 1, 8, 1, 10, '#7a4a28');
  s.box(x0 + 1, y0 + 1, 2, 6, 1, 8, (x, y, z, i, j, l) => {
    if (l === 7) return '#ff6fb1';
    if (l === 6) return '#f5eefc';
    return (i + l) % 2 ? '#f5eefc' : '#e3d8f4';
  });
  for (const [i, l] of [[1, 4], [3, 2], [4, 5], [2, 1]]) s.set(x0 + 1 + i, y0 + 1, 2 + l, '#7d55e0');
  s.set(x0 + 4, y0 + 1, 5, '#ffd47a', E);
  s.box(x0 + 3, y0, 11, 2, 2, 1, '#c9cde0');
  s.box(x0 + 3, y0 + 1, 10, 2, 1, 1, '#8b90ab');
  // a little stand behind it
  s.box(x0 + 1, y0 - 3, 1, 1, 3, 1, '#5a3620'); s.box(x0 + 6, y0 - 3, 1, 1, 3, 1, '#5a3620');
  s.light(6, 10, 7, '#b99bff', 6, 0.6, 0.5, 'lamp');
}

function future(s: Scene) {
  tile(s, '#5ec8ff');
  // a runway with lights, a small plane above it, flying toward us
  s.box(0, 4, 1, N, 4, 1, '#3a3060');
  for (let x = 0; x < N; x += 2) s.set(x, 6, 1, '#ffd47a', E);
  const white = '#f5eefc', pink = '#ff6fb1', z = 6;
  s.box(1, 5, z, 9, 2, 2, white);              // fuselage along x
  s.box(10, 5, z, 1, 2, 2, '#5ec8ff', E);      // the nose window
  s.box(4, 5, z + 2, 2, 2, 1, '#5ec8ff');      // cockpit glass
  s.box(5, 0, z, 2, 12, 1, white);             // wings across y
  s.set(5, 0, z, pink, E); s.set(5, 11, z, '#5ef2e6', E);
  s.box(1, 3, z + 1, 2, 6, 1, white);          // tail plane
  s.box(1, 5, z + 2, 2, 1, 3, pink);           // fin
  s.box(2, 5, 3, 7, 2, 1, '#1c1538');          // its shadow on the runway
  s.light(9, 6, z + 2, '#5ec8ff', 6, 0.6, 0.5, 'sky');
}

const SCENES: Record<HubKind, (s: Scene) => void> = { safehouse, arcade, memories, decide, planner, future };
const cache = new Map<HubKind, string>();

/** The hub icon as a picture (PNG data URL), drawn once per session. */
export function hubIcon(kind: HubKind): string {
  const hit = cache.get(kind);
  if (hit) return hit;
  const s = new Scene(N, 14);
  SCENES[kind](s);
  const r = render(s, { T: 4, ambient: [0.88, 0.86, 1], shade: [1, 0.64, 0.8], ao: 0.32, rim: 0.18, pad: 2, lightOn: () => true });
  const url = r.canvas.toDataURL();
  cache.set(kind, url);
  return url;
}
