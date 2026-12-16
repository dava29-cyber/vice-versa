// The safehouse as a voxel diorama: the flat (walls, floors, windows, the things that are always
// there) and a model for every item in the shop, each built where its slot stands.
import { Scene, render, type RGB, type Rendered, type Light } from './voxel';
import type { Slot } from '../game/room';

export const ROOM_N = 32;
export const ROOM_H = 12;
export type TimeOfDay = 'dawn' | 'day' | 'sunset' | 'night';

export function timeOfDay(now = new Date()): TimeOfDay {
  const h = Number(now.toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }));
  if (h >= 5 && h < 7) return 'dawn';
  if (h >= 7 && h < 17) return 'day';
  if (h >= 17 && h < 20) return 'sunset';
  return 'night';
}

const hh = (x: number, y: number, z = 0) => {
  let v = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791);
  v = Math.imul(v ^ (v >>> 13), 1274126177);
  return ((v ^ (v >>> 16)) >>> 0) / 4294967295;
};

export interface RoomState {
  tod: TimeOfDay;
  lightsOn: boolean;
  tvOn: boolean;
  musicOn: boolean;
  trophies: number;
}

// ─── the flat ───

const SKY: Record<TimeOfDay, { glass: (u: number, z: number, top: number) => string; ambient: RGB; sky: [string, number] }> = {
  night: {
    glass: (u, z, top) => { const r = hh(u, z, 7); return r > 0.86 ? '#ffd76a' : r > 0.81 ? '#ff5fa2' : z >= top - 1 ? '#1b1640' : hh(Math.floor(u / 2), 3) * 5 + top - 6 > z ? '#120e2a' : '#221a4d'; },
    ambient: [0.48, 0.45, 0.66], sky: ['#7aa2ff', 0.45],
  },
  sunset: {
    glass: (u, z, top) => { const t = (top - z); return hh(Math.floor(u / 2), 3) * 4 + top - 6 > z ? '#3b2457' : t <= 1 ? '#7d5cc6' : t <= 3 ? '#e06aa6' : '#ffb36b'; },
    ambient: [0.62, 0.5, 0.66], sky: ['#ffa45c', 0.8],
  },
  dawn: {
    glass: (u, z, top) => hh(Math.floor(u / 2), 3) * 4 + top - 6 > z ? '#6b5a8a' : top - z <= 2 ? '#c9a7e0' : '#ffd1a8',
    ambient: [0.64, 0.58, 0.74], sky: ['#ffd1a8', 0.6],
  },
  day: {
    glass: (u, z, top) => hh(Math.floor(u / 2), 3) * 4 + top - 6 > z ? (hh(u, z, 2) > 0.8 ? '#cfe3ff' : '#7f93b8') : top - z <= 2 ? '#8fd0ff' : '#bfe6ff',
    ambient: [0.86, 0.84, 0.94], sky: ['#fff4dc', 0.55],
  },
};

export const ambientFor = (tod: TimeOfDay): RGB => SKY[tod].ambient;

function shell(s: Scene, st: RoomState) {
  const { N, H } = s;
  s.owner = undefined;
  s.box(0, 0, -3, N, N, 3, (x, y, z) => z === -1 ? '#4b3f6e' : (x + y) % 4 === 0 ? '#251c3a' : '#1d162e');
  s.box(0, 0, 0, N, N, 1, (x, y) => {
    if (x <= 11 && y <= 12) return (x + y) % 2 ? '#4b2d63' : '#51336b'; // bedroom carpet
    if (x >= 13 && y <= 9) return (x + y) % 2 ? '#e7e1f2' : '#2b2540'; // kitchen tiles
    if (x <= 11) { const row = Math.floor(x / 2); return (y + row * 3) % 7 === 0 ? '#3a2424' : row % 2 ? '#553636' : '#4d3030'; } // living: dark wood
    return hh(x, y) > 0.72 ? '#544a72' : '#4a4266'; // lounge: concrete
  });
  for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
    const sides: ('x0' | 'x1' | 'y0' | 'y1')[] = [];
    if (x === 0) sides.push('x0'); if (x === N - 1) sides.push('x1');
    if (y === 0) sides.push('y0'); if (y === N - 1) sides.push('y1');
    if (!sides.length) continue;
    for (let z = 1; z <= H; z++) {
      const u = sides.includes('x0') || sides.includes('x1') ? y : x;
      s.set(x, y, z, z === H ? '#6a58a0' : z === 1 ? '#1e1730' : u % 4 === 0 ? '#3e3160' : '#32274c', { sides });
    }
  }
  // wall between the bedroom and the kitchen, with a doorway
  // a half wall between the bedroom and the kitchen, so you can see over it
  s.box(12, 1, 1, 1, 12, 5, (x, y, z) => z === 5 ? '#6a58a0' : z === 1 ? '#1e1730' : '#2f2547');
  s.clear(12, 6, 1, 1, 3, 5);

  // windows: the city outside, as it is right now in New York
  const sky = SKY[st.tod];
  s.owner = 'window';
  for (let y = 3; y <= 9; y++) for (let z = 3; z <= 10; z++) {
    const frame = y === 3 || y === 9 || z === 3 || z === 10 || y === 6;
    s.set(0, y, z, frame ? '#8a7fb0' : sky.glass(y, z, 10), frame ? { sides: ['x0'] } : { sides: ['x0'], e: true });
  }
  s.box(1, 3, 3, 1, 7, 1, '#a99cc8', { side: 'x0' });
  for (let x = 14; x <= 23; x++) for (let z = 6; z <= 10; z++) {
    const frame = x === 14 || x === 23 || z === 6 || z === 10;
    s.set(x, 0, z, frame ? '#8a7fb0' : sky.glass(x, z, 10), frame ? { sides: ['y0'] } : { sides: ['y0'], e: true });
  }
  s.lights.push({ x: 3, y: 6.5, z: 8, c: hexRGB(sky.sky[0]), r: 12, i: sky.sky[1], glow: st.tod === 'night' ? 0 : 5, kind: 'sky' });
  s.lights.push({ x: 18.5, y: 2.5, z: 8, c: hexRGB(sky.sky[0]), r: 11, i: sky.sky[1] * 0.8, glow: 0, kind: 'sky' });

  // the photo frame (the picture itself is laid on by the screen), calendar, trophies
  s.owner = 'photo';
  for (let y = 25; y <= 29; y++) for (let z = 8; z <= 11; z++) {
    const frame = y === 25 || y === 29 || z === 8 || z === 11;
    s.set(1, y, z, frame ? '#d9b26a' : '#2a1c45', { side: 'x0' });
  }
  s.owner = 'calendar';
  s.box(1, 12, 6, 1, 3, 3, (x, y, z) => z === 8 ? '#e2264d' : (y + z) % 2 ? '#f4efe6' : '#d9d2e6', { side: 'x0' });
  s.set(1, 13, 6, '#e2264d', { side: 'x0' });
  // trophies stand on top of the half wall
  s.owner = 'trophies';
  const cups = ['#f2c14e', '#d7dbe6', '#e0a06a'];
  const spots = [1, 2, 3, 4, 5, 9, 10, 11, 12];
  for (let i = 0; i < Math.min(st.trophies, spots.length); i++) s.set(12, spots[i], 6, cups[i % 3]);
  s.set(12, 1, 5, '#6a58a0'); // something to tap even with no trophies yet
  s.owner = undefined;
}

const hexRGB = (c: string): RGB => [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];

// ─── the things you can buy ───

type Model = (s: Scene, st: RoomState) => void;
const E = { e: true } as const;
const leaves = (s: Scene, pts: number[][]) => pts.forEach(([x, y, z], i) => s.set(x, y, z, i % 3 === 0 ? '#2f8f57' : i % 3 === 1 ? '#4caf6e' : '#6fcf87'));

function queen(s: Scene, blanket: string, stripe: string) {
  s.box(3, 1, 1, 6, 1, 4, (x, y, z) => z === 4 ? '#ff4f9a' : '#1d1830');
  s.box(3, 2, 1, 6, 6, 1, '#2a2240');
  s.box(3, 2, 2, 6, 6, 1, '#e9e4f5');
  s.box(3, 4, 3, 6, 4, 1, (x, y) => y === 5 ? stripe : blanket);
  s.box(3, 2, 3, 2, 2, 1, '#ffffff'); s.box(6, 2, 3, 2, 2, 1, '#ffffff');
}
function sofa(s: Scene, frame: string, cushion: string) {
  s.box(7, 17, 1, 3, 8, 1, frame);
  s.box(7, 18, 2, 2, 6, 1, cushion);
  s.box(9, 17, 2, 1, 8, 3, frame);
  s.box(7, 17, 2, 2, 1, 2, frame); s.box(7, 24, 2, 2, 1, 2, frame);
}
function lampOn(s: Scene, x: number, y: number, z: number, c: string, r = 7, glow = 3) { s.light(x, y, z, c, r, 0.95, glow, 'lamp'); }

export const MODELS: Record<string, Model> = {
  // bedroom
  mattress: (s) => {
    s.box(3, 2, 1, 6, 6, 1, '#f1ecf7');
    s.box(3, 5, 2, 6, 3, 1, (x) => x % 2 ? '#7b5cc6' : '#6b4fb5');
    s.box(3, 2, 2, 2, 2, 1, '#ffffff'); s.box(6, 2, 2, 2, 1, 1, '#ffffff');
  },
  bed_queen: (s) => queen(s, '#d9367f', '#ff7ab6'),
  bed_canopy: (s) => {
    queen(s, '#9c1b3a', '#d04466');
    for (const [x, y] of [[3, 1], [8, 1], [3, 7], [8, 7]]) s.box(x, y, 1, 1, 1, 8, '#2a1e45');
    for (let x = 3; x <= 8; x++) { s.set(x, 1, 8, '#5a2440'); s.set(x, 7, 8, '#5a2440'); }
    for (let y = 2; y <= 6; y++) { s.set(3, y, 8, '#5a2440'); s.set(8, y, 8, '#5a2440'); }
    for (let z = 5; z <= 7; z++) { s.set(3, 6, z, '#c44569'); s.set(8, 6, z, '#c44569'); }
    for (let x = 4; x <= 7; x++) s.set(x, 7, 7, x % 2 ? '#ffe39a' : '#ffd166', E);
    s.light(5.5, 5, 7, '#ffcf7a', 6, 0.6, 3, 'lamp');
  },
  crate_side: (s) => { s.box(9, 1, 1, 2, 2, 2, (x, y, z) => z === 2 ? '#c89a62' : '#a0764a'); s.set(9, 2, 3, '#14121d'); },
  nightstand_wood: (s) => {
    s.box(9, 1, 1, 2, 2, 2, (x, y, z) => z === 2 ? '#6d4632' : '#5a3a2a');
    s.set(10, 2, 1, '#d9b26a');
    s.set(9, 1, 3, '#d9b26a'); s.set(9, 1, 4, '#ffd38a', E);
    lampOn(s, 9.5, 1.5, 4.5, '#ffc27a', 7, 3);
  },
  nightstand_neon: (s) => {
    s.box(9, 1, 1, 2, 2, 2, (x, y, z) => y === 2 && z === 1 ? '#ff4f9a' : '#1d1830', { e: false });
    s.box(9, 2, 1, 2, 1, 1, '#ff4f9a', E);
    s.set(10, 1, 3, '#43e8ff', E); s.set(10, 1, 4, '#43e8ff', E);
    lampOn(s, 10.5, 2, 3, '#ff4f9a', 7, 4);
  },
  poster_movie: (s) => s.pixels(['GGGGG', 'GPPPG', 'GSSSG', 'GKSKG', 'GKKKG', 'GGGGG'], (c, r) => [4 + c, 1, 6 + r],
    { G: '#d9b26a', P: '#ff7d9b', S: '#ffc27a', K: '#2a1a40' }, { side: 'y0' }),
  map_nyc: (s) => s.pixels(['GGGGGGG', 'GBLLWBG', 'GBLRLBG', 'GBWLLBG', 'GBLLRBG', 'GGGGGGG'], (c, r) => [3 + c, 1, 6 + r],
    { G: '#8a6a3a', B: '#8fc3e0', L: '#efe4cc', W: '#7cbf86', R: '#d8344f' }, { side: 'y0' }),
  // a cork board: photos of the dream you reached, pins, a gold star (Together: Dream come true)
  vision_board: (s) => s.pixels(['GGGGGGG', 'GCPPCYG', 'GCPPCCG', 'GWWCRCG', 'GWWCPPG', 'GCCYPPG', 'GGGGGGG'], (c, r) => [3 + c, 1, 5 + r],
    { G: '#6d4632', C: '#c49a63', P: '#ff9fc0', W: '#efe4cc', Y: '#ffd166', R: '#d8344f' }, { side: 'y0' }),
  neon_heart: (s) => {
    s.pixels(['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'], (c, r) => [2 + c, 1, 6 + r], { X: '#ff4f9a' }, { side: 'y0', e: true });
    s.light(5.5, 2.5, 8.5, '#ff4f9a', 11, 1.1, 9, 'neon');
  },
  blinds: (s) => { for (let y = 3; y <= 9; y++) for (let z = 7; z <= 10; z++) s.set(1, y, z, z % 2 ? '#d9d2e6' : '#b8afcc', { side: 'x0' }); },
  curtains_velvet: (s) => {
    for (let z = 2; z <= 10; z++) { s.set(1, 2, z, z % 2 ? '#8e1b3a' : '#a8324a', { side: 'x0' }); s.set(1, 10, z, z % 2 ? '#a8324a' : '#8e1b3a', { side: 'x0' }); }
    s.box(1, 2, 11, 1, 9, 1, '#d9b26a', { side: 'x0' });
  },
  clothes_rack: (s) => {
    s.box(9, 12, 1, 1, 1, 6, '#b3bcd1'); s.box(11, 12, 1, 1, 1, 6, '#b3bcd1'); s.box(9, 12, 6, 3, 1, 1, '#b3bcd1');
    ['#ff4f9a', '#43e8ff', '#ffd166'].forEach((c, i) => s.box(9 + i, 11, 3, 1, 1, 3, c));
    s.box(9, 11, 1, 3, 1, 1, '#2a2240');
  },
  wardrobe: (s) => {
    s.box(9, 11, 1, 3, 2, 8, (x, y, z) => z === 8 ? '#4a3a70' : y === 12 && x === 10 ? '#2a1e45' : '#3b2a55');
    s.set(10, 12, 4, '#d9b26a'); s.set(9, 12, 4, '#d9b26a');
  },
  fish_bowl: (s) => {
    s.box(3, 11, 1, 2, 2, 2, '#3b2a55');
    s.box(3, 11, 3, 2, 2, 2, (x, y, z) => z === 4 && y === 12 ? '#bfefff' : '#5fd0ff', E);
    s.set(4, 12, 3, '#ff9f43', E);
    s.light(4, 12, 4, '#5fd0ff', 4, 0.5, 2, 'neon');
  },
  cat_bed: (s) => {
    s.box(2, 10, 1, 3, 3, 1, (x, y) => x === 3 && y === 11 ? '#ffd1e0' : '#ff7ab6');
    s.set(2, 11, 2, '#ff9f43'); s.set(3, 11, 2, '#ff9f43'); s.set(4, 11, 2, '#ffb066'); s.set(4, 11, 3, '#e88a30'); s.set(2, 12, 2, '#e88a30');
  },
  // kitchen
  kitchenette: (s) => {
    s.box(13, 1, 1, 6, 2, 3, (x, y, z) => z === 3 ? '#d8d4e6' : z === 1 ? '#262036' : '#3b3252');
    s.set(15, 2, 3, '#8a93ab'); s.set(15, 1, 3, '#5f6680');
    s.set(17, 1, 3, '#14121d'); s.set(17, 2, 3, '#14121d');
  },
  kitchen_marble: (s) => {
    s.box(13, 1, 1, 12, 2, 3, (x, y, z) => z === 3 ? (hh(x, y, 9) > 0.8 ? '#d6d3e6' : '#ecebf5') : z === 1 ? '#1f1a30' : x % 3 === 0 ? '#251f3c' : '#2c2547');
    s.set(15, 2, 3, '#9aa3b8'); s.set(15, 1, 3, '#6f7894');
    s.box(20, 1, 3, 2, 2, 1, '#111018'); s.set(20, 2, 3, '#ff5a3c', E);
    for (let x = 13; x <= 24; x++) s.set(x, 2, 1, '#43e8ff', E);
    s.light(18.5, 3.5, 1.5, '#43e8ff', 5, 0.5, 0, 'neon');
  },
  fridge_mini: (s) => { s.box(26, 1, 1, 2, 2, 3, (x, y, z) => z === 3 ? '#eef0f6' : '#d8dce8'); s.set(27, 2, 2, '#6a7390'); },
  fridge_retro: (s) => {
    s.box(26, 1, 1, 3, 2, 7, '#9ee6c8'); s.clear(26, 1, 7, 1, 1, 1); s.clear(28, 1, 7, 1, 1, 1);
    s.set(28, 2, 5, '#e8eef6'); s.set(28, 2, 3, '#e8eef6'); s.box(26, 2, 4, 3, 1, 1, '#7fcfb0');
  },
  fridge_steel: (s) => {
    s.box(26, 1, 1, 3, 2, 8, (x, y, z) => z === 5 ? '#8a93ab' : '#b3bcd1');
    s.set(27, 2, 3, '#43e8ff', E); s.set(28, 2, 6, '#6a7390'); s.set(28, 2, 3, '#6a7390');
  },
  kettle: (s) => { s.set(16, 1, 4, '#ef476f'); s.set(16, 1, 5, '#2a2240'); s.set(17, 1, 4, '#ffffff'); },
  coffee_machine: (s) => { s.box(16, 1, 4, 2, 1, 2, '#2a2a35'); s.set(17, 1, 5, '#ff5a3c', E); s.set(16, 2, 4, '#ffffff'); },
  espresso_bar: (s) => {
    s.box(16, 1, 4, 2, 1, 2, (x, y, z) => z === 5 ? '#e0c088' : '#c9a45c');
    s.set(16, 2, 4, '#ffffff'); s.set(17, 2, 4, '#ffffff'); s.set(16, 1, 6, '#ffffff', E);
  },
  table_bistro: (s) => {
    s.box(18, 5, 2, 2, 2, 1, '#ecebf5'); s.set(18, 5, 1, '#2a2240'); s.set(19, 6, 1, '#2a2240');
    s.set(16, 6, 1, '#ff4f9a'); s.set(16, 6, 2, '#ff4f9a'); s.set(21, 5, 1, '#ff4f9a'); s.set(21, 5, 2, '#ff4f9a');
    s.set(18, 5, 3, '#ffd166', E); s.light(18.5, 5.5, 4, '#ffd9a0', 5, 0.6, 2, 'lamp');
  },
  island_bar: (s) => {
    s.box(15, 5, 1, 7, 2, 3, (x, y, z) => z === 3 ? '#ecebf5' : '#3b2f5e');
    for (let x = 15; x <= 21; x++) s.set(x, 7, 1, '#ffd9a0', E);
    for (const x of [16, 18, 20]) { s.set(x, 8, 1, '#1d1830'); s.set(x, 8, 2, '#ff4f9a'); }
    s.set(17, 5, 4, '#ffd166'); s.set(19, 6, 4, '#7bdff2');
    lampOn(s, 18.5, 6.5, 7, '#ffd9a0', 9, 5);
  },
  herb_pots: (s) => {
    s.box(29, 1, 1, 2, 1, 2, '#5a3a2a');
    s.set(29, 1, 3, '#c4663f'); s.set(30, 1, 3, '#c4663f');
    leaves(s, [[29, 1, 4], [30, 1, 4], [29, 2, 4]]);
  },
  tree_fig: (s) => {
    s.box(29, 2, 1, 2, 2, 2, '#e7e1f2');
    s.box(29, 2, 3, 1, 1, 4, '#7a5a3a');
    leaves(s, [[29, 2, 7], [30, 2, 7], [29, 3, 7], [28, 2, 8], [29, 2, 8], [30, 3, 8], [29, 1, 8], [29, 3, 9], [30, 2, 9], [29, 2, 10], [28, 3, 9], [30, 1, 7]]);
  },
  neon_open: (s) => {
    s.pixels(['CCCCCC', 'CRRRRC', 'CRRRRC', 'CCCCCC'], (c, r) => [25 + c, 1, 9 + r], { C: '#43e8ff', R: '#ff3b5c' }, { side: 'y0', e: true });
    s.light(27.5, 2.5, 10, '#ff3b5c', 7, 0.8, 5, 'neon');
  },
  neon_vv: (s) => {
    s.pixels(['P.P.C.C', 'P.P.C.C', '.P...C.'], (c, r) => [24 + c, 1, 9 + r], { P: '#ff4f9a', C: '#43e8ff' }, { side: 'y0', e: true });
    s.light(27, 2.5, 10, '#c86bff', 8, 0.9, 6, 'neon');
  },
  aquarium: (s) => {
    s.box(23, 10, 1, 7, 2, 2, '#1d1830');
    s.box(23, 10, 3, 7, 2, 4, (x, y, z) => z === 3 ? '#e8d5a0' : z === 4 && hh(x, y) > 0.6 ? '#2f8f57' : hh(x, z, 4) > 0.86 ? '#ff9f43' : hh(x, z, 5) > 0.9 ? '#ff5fa2' : z === 6 ? '#5fd0ff' : '#2da4e8', E);
    s.box(23, 10, 7, 7, 2, 1, '#b3bcd1');
    s.light(26.5, 12, 5, '#43c8ff', 8, 0.7, 6, 'neon');
  },
  // living room
  tv_box: (s, st) => {
    s.box(1, 19, 1, 2, 3, 2, (x, y, z) => y === 20 && z === 2 ? '#d9b380' : '#b98a55');
    s.box(1, 20, 3, 1, 2, 2, '#2a2a35');
    s.box(2, 20, 3, 1, 1, 1, st.tvOn ? '#7bdff2' : '#1a1825', st.tvOn ? E : {});
    if (st.tvOn) s.light(3, 20.5, 3.5, '#7bdff2', 5, 0.6, 3, 'screen');
  },
  tv_crt: (s, st) => {
    s.box(1, 18, 1, 2, 6, 2, (x, y, z) => z === 2 ? '#4a3a6e' : '#3b2a55');
    s.box(1, 19, 3, 2, 4, 3, '#6d6a7a');
    s.box(2, 20, 4, 1, 2, 1, st.tvOn ? '#8ff0c8' : '#22202d', st.tvOn ? E : {});
    s.set(2, 22, 4, '#ff5a3c', E);
    if (st.tvOn) s.light(3.5, 21, 4.5, '#8ff0c8', 7, 0.7, 4, 'screen');
  },
  tv_big: (s, st) => {
    s.box(1, 17, 1, 2, 8, 2, '#1d1830');
    for (let y = 17; y <= 24; y++) s.set(2, y, 1, '#43e8ff', E);
    const show = ['#ffb36b', '#ff5fa2', '#c06bff', '#7b8cff', '#5fd0ff'];
    for (let y = 17; y <= 24; y++) for (let z = 4; z <= 8; z++) {
      const edge = y === 17 || y === 24 || z === 4 || z === 8;
      s.set(1, y, z, edge ? '#0d0b14' : st.tvOn ? show[(z - 5 + (y > 20 && z === 5 ? 1 : 0)) % 5] : '#16141f', edge || !st.tvOn ? { side: 'x0' } : { side: 'x0', e: true });
    }
    if (st.tvOn) s.light(3.5, 20.5, 6, '#9a7bff', 10, 0.95, 7, 'screen');
  },
  couch_thrift: (s) => sofa(s, '#c98a2c', '#e5aa45'),
  sofa_velvet: (s) => sofa(s, '#9c1b3a', '#c0284c'),
  sofa_corner: (s) => {
    sofa(s, '#5a33b8', '#7d55e0');
    s.box(3, 25, 1, 7, 2, 1, '#5a33b8'); s.box(3, 25, 2, 6, 1, 1, '#7d55e0'); s.box(3, 26, 2, 7, 1, 3, '#5a33b8');
    s.box(7, 24, 2, 2, 1, 2, null);
    s.box(7, 24, 2, 2, 1, 1, '#7d55e0');
  },
  rug_neon: (s) => s.box(3, 16, 0, 7, 11, 1, (x, y) => x === 3 || x === 9 || y === 16 || y === 26 ? '#ff4f9a' : (x + y) % 4 === 0 ? '#43e8ff' : '#25707f'),
  rug_persian: (s) => s.box(3, 16, 0, 7, 11, 1, (x, y) => {
    if (x === 3 || x === 9 || y === 16 || y === 26) return '#5e1525';
    if (x === 4 || x === 8 || y === 17 || y === 25) return '#d9b26a';
    return (Math.abs(x - 6) + Math.abs(y - 21)) % 3 === 0 ? '#d9b26a' : '#9c1b3a';
  }),
  table_crate: (s) => { s.box(4, 19, 1, 2, 1, 1, '#a0764a'); s.box(4, 22, 1, 2, 1, 1, '#a0764a'); s.box(4, 19, 2, 2, 4, 1, '#c89a62'); s.set(4, 20, 3, '#ff8fab'); },
  table_glass: (s) => {
    for (const [x, y] of [[4, 19], [5, 19], [4, 22], [5, 22]]) s.set(x, y, 1, '#2a2240');
    s.box(4, 19, 2, 2, 4, 1, '#a9dcf2'); s.set(4, 21, 3, '#ff4f9a'); s.set(5, 20, 3, '#ffd166', E);
  },
  // a low table with a chessboard and two pieces mid-game (Together: Of one mind)
  table_chess: (s) => {
    for (const [x, y] of [[4, 19], [5, 19], [4, 22], [5, 22]]) s.set(x, y, 1, '#3b2a55');
    s.box(4, 19, 2, 2, 4, 1, (x, y) => (x + y) % 2 ? '#efe4cc' : '#2a1e45');
    s.set(4, 20, 3, '#f4f1ea'); s.set(5, 21, 3, '#ff4f9a');
  },
  bulb: (s) => { s.set(10, 14, 1, '#a0764a'); s.set(10, 14, 2, '#3a3a4a'); s.set(10, 14, 3, '#fff1c7', E); lampOn(s, 10.5, 14.5, 3.5, '#ffe7b0', 7, 3); },
  lamp_lava: (s) => {
    s.box(10, 14, 1, 1, 1, 2, '#2a2240');
    s.set(10, 14, 3, '#ff5fa2', E); s.set(10, 14, 4, '#ffd166', E); s.set(10, 14, 5, '#ff5fa2', E);
    lampOn(s, 10.5, 14.5, 4.5, '#ff5fa2', 8, 4);
  },
  lamp_arc: (s) => {
    s.box(10, 14, 1, 1, 1, 7, '#2a2240');
    [[10, 15, 8], [9, 16, 8], [9, 17, 8]].forEach(([x, y, z]) => s.set(x, y, z, '#2a2240'));
    s.set(9, 18, 7, '#ffe1a6', E); s.set(9, 18, 8, '#3a3a4a');
    lampOn(s, 9.5, 18.5, 6.5, '#ffd08a', 10, 5);
  },
  plant_cactus: (s) => {
    s.box(1, 15, 1, 2, 2, 1, '#c4663f');
    s.box(1, 15, 2, 1, 1, 4, '#3f9c5d'); s.set(2, 15, 4, '#4caf6e'); s.set(2, 15, 5, '#4caf6e'); s.set(1, 16, 3, '#4caf6e'); s.set(1, 15, 6, '#ff5fa2');
  },
  plant_monstera: (s) => {
    s.box(1, 15, 1, 2, 2, 2, (x, y, z) => z === 2 ? '#f4f1ea' : '#e7e1f2');
    leaves(s, [[1, 15, 3], [2, 16, 3], [1, 16, 4], [2, 15, 4], [1, 14, 4], [2, 17, 4], [1, 15, 5], [2, 16, 5], [3, 15, 4], [1, 16, 6]]);
  },
  plant_palm: (s) => {
    s.box(1, 15, 1, 2, 2, 2, '#c4663f');
    s.box(1, 15, 3, 1, 1, 5, '#8a6a3a');
    leaves(s, [[1, 15, 8], [2, 15, 8], [1, 16, 8], [1, 14, 8], [3, 15, 7], [1, 17, 7], [1, 13, 7], [2, 16, 9], [1, 15, 9]]);
  },
  bookshelf: (s) => {
    s.box(1, 26, 1, 2, 4, 7, (x, y, z) => z === 1 || z === 4 || z === 7 ? '#4a3a70' : x === 1 ? '#2a1e45' : null);
    const books = ['#ff4f9a', '#43e8ff', '#ffd166', '#7d55e0', '#ef476f', '#6fcf87', '#e9e4f5'];
    for (let y = 26; y <= 29; y++) for (const z of [2, 3, 5, 6]) if (hh(y, z, 3) > 0.22) s.set(2, y, z, books[Math.floor(hh(y, z, 4) * books.length)]);
  },
  shelf_vinyl: (s) => {
    s.box(1, 26, 1, 2, 4, 7, (x, y, z) => z === 1 || z === 4 || z === 7 ? '#1d1830' : x === 1 ? '#14101f' : null);
    const covers = ['#ff4f9a', '#43e8ff', '#ffd166', '#c06bff', '#ff8a3c'];
    for (let y = 26; y <= 29; y++) for (const z of [2, 3, 5, 6]) s.set(2, y, z, covers[(y + z * 2) % covers.length], (y + z) % 5 === 0 ? E : {});
    s.light(3, 28, 4, '#c06bff', 5, 0.5, 3, 'neon');
  },
  // photo albums on the bottom shelf, framed photos on the top one (Together: Scrapbook)
  album_shelf: (s) => {
    s.box(1, 26, 1, 2, 4, 7, (x, y, z) => z === 1 || z === 4 || z === 7 ? '#8a5a3c' : x === 1 ? '#5a3a2a' : null);
    const albums = ['#ff9fc0', '#a3d9ff', '#ffe08a', '#c9b3ff'];
    for (let y = 26; y <= 29; y++) { s.set(2, y, 2, albums[y - 26]); s.set(2, y, 3, albums[y - 26]); }
    for (const y of [26, 28]) { s.set(2, y, 5, '#d9b26a'); s.set(2, y, 6, y === 26 ? '#ff7d9b' : '#8fc3e0'); s.set(2, y + 1, 5, '#d9b26a'); s.set(2, y + 1, 6, '#d9b26a'); }
    s.set(2, 27, 8, '#ffd166', E);
    s.light(3, 27.5, 6, '#ffd8a0', 4, 0.4, 2, 'lamp');
  },
  // game corner
  ping_pong: (s) => {
    for (const [x, y] of [[16, 17], [23, 17], [16, 20], [23, 20]]) s.set(x, y, 1, '#2a2240');
    s.box(16, 17, 2, 8, 4, 1, (x, y) => y === 18 || y === 19 ? (x === 19 || x === 20 ? '#ffffff' : '#1f6fd1') : '#1f6fd1');
    s.box(19, 17, 3, 1, 4, 1, '#e9e4f5');
    s.set(17, 18, 3, '#ff8a3c');
  },
  pool_table: (s) => {
    s.box(16, 16, 1, 8, 5, 2, '#3b2216');
    s.box(16, 16, 3, 8, 5, 1, (x, y) => x === 16 || x === 23 || y === 16 || y === 20 ? '#6a3c22' : '#1f9e6e');
    s.set(18, 18, 4, '#ffffff'); s.set(20, 17, 4, '#ff4f9a'); s.set(21, 19, 4, '#ffd166'); s.set(20, 19, 4, '#2a2240');
    lampOn(s, 19.5, 18.5, 8, '#ffe7a8', 9, 5);
  },
  pinball: (s) => {
    s.box(28, 12, 1, 2, 4, 1, '#2a2240');
    s.box(28, 12, 2, 2, 4, 1, (x, y) => (x + y) % 2 ? '#ff4f9a' : '#7d55e0', E);
    s.box(28, 12, 3, 2, 1, 3, (x, y, z) => z === 5 ? '#ffd166' : '#24183f', { e: false });
    s.set(28, 12, 5, '#ffd166', E); s.set(29, 12, 5, '#43e8ff', E);
    s.light(29, 15, 4, '#ff4f9a', 5, 0.6, 3, 'neon');
  },
  arcade: (s) => {
    s.box(28, 13, 1, 2, 2, 7, (x, y, z) => x === 29 && y === 13 && z % 2 ? '#ff4f9a' : '#24183f');
    s.box(28, 14, 5, 2, 1, 2, '#5ef2c1', E);
    s.box(28, 14, 4, 2, 1, 1, '#14101f'); s.set(29, 14, 4, '#ff5fa2', E);
    s.box(28, 14, 7, 2, 1, 1, '#ff4f9a', E);
    s.light(29, 16, 5.5, '#5ef2c1', 5, 0.7, 3, 'neon');
  },
  record_player: (s, st) => {
    s.box(28, 18, 1, 2, 2, 2, (x, y, z) => z === 2 ? '#6d4632' : '#5a3a2a');
    s.set(28, 19, 1, '#ff4f9a'); s.set(29, 19, 1, '#43e8ff');
    s.box(28, 18, 3, 2, 2, 1, '#1d1830'); s.set(29, 19, 3, st.musicOn ? '#ff4f9a' : '#a02a65', st.musicOn ? E : {});
    if (st.musicOn) { s.set(29, 20, 5, '#ffd166', E); s.set(28, 20, 6, '#43e8ff', E); }
  },
  jukebox: (s, st) => {
    s.box(28, 18, 1, 2, 2, 6, (x, y, z) => z === 6 ? '#c9a45c' : '#6a2a4a');
    const tubes = ['#ff4f9a', '#ffd166', '#43e8ff', '#ff8a3c'];
    for (let z = 2; z <= 5; z++) { s.set(28, 19, z, tubes[z - 2], E); s.set(29, 19, z, tubes[(z - 1) % 4], E); }
    s.light(29, 20.5, 4, '#ff8a3c', 7, st.musicOn ? 1 : 0.6, st.musicOn ? 6 : 3, 'neon');
  },
  bar_cart: (s) => {
    for (const [x, y] of [[28, 25], [29, 25], [28, 26], [29, 26]]) s.set(x, y, 1, '#c9a45c');
    s.box(28, 25, 2, 2, 2, 1, '#e0c088');
    s.set(28, 25, 3, '#6fcf87'); s.set(29, 26, 3, '#ffd166', E); s.set(28, 26, 3, '#ffffff');
  },
  home_bar: (s) => {
    s.box(25, 24, 1, 6, 2, 3, (x, y, z) => z === 3 ? '#ecebf5' : '#3b2f5e');
    for (let x = 25; x <= 30; x++) s.set(x, 25, 1, '#ff4f9a', E);
    for (const x of [26, 28, 30]) { s.set(x, 27, 1, '#1d1830'); s.set(x, 27, 2, '#43e8ff'); }
    s.set(26, 24, 4, '#6fcf87'); s.set(27, 24, 4, '#ffd166', E); s.set(29, 24, 4, '#ef476f');
    s.light(27.5, 26, 2, '#ff4f9a', 6, 0.6, 4, 'neon');
  },
  piggy: (s) => { s.set(13, 28, 1, '#ff8fab'); s.set(14, 28, 1, '#ff8fab'); s.set(14, 29, 1, '#ffb3c6'); s.set(13, 28, 2, '#ff6f95'); },
  safe_gold: (s) => { s.box(13, 28, 1, 2, 2, 2, '#d4a93a'); s.set(14, 29, 2, '#8a6a20'); s.set(13, 29, 1, '#b8902a'); },
};

/** Where to put the marker for an empty spot, and where an item "is" when tapped. */
export const SLOT_ANCHOR: Record<Slot, [number, number, number]> = {
  bed: [6, 5, 2], nightstand: [10, 2, 2], wall: [6, 1, 8.5], curtains: [1, 6, 7], closet: [10.5, 12, 3], pet: [3.5, 11.5, 1.5],
  kitchen: [18.5, 2, 3], fridge: [27.5, 2, 3], coffee: [17, 2, 4.5], dining: [18.5, 6.5, 2], greenery: [30, 2.5, 3], neon: [27.5, 1, 10], aquarium: [26.5, 11, 4],
  tv: [2, 20.5, 4], sofa: [8.5, 21, 2], rug: [6.5, 21, 0.5], table: [5, 21, 2], light: [10.5, 14.5, 2], plant: [2, 16, 2], shelf: [2, 28, 4],
  games: [20, 18.5, 2], arcade: [29, 14, 4], music: [29, 19, 2], bar: [27.5, 25.5, 2], safe: [14, 29, 1],
};

/** Where the memory photo is laid on the wall: top-left, top-right, bottom-left as you look at it. */
export const PHOTO_QUAD = { p0: [2, 29, 11] as [number, number, number], p1: [2, 26, 11] as [number, number, number], p2: [2, 29, 9] as [number, number, number], side: 'x0' as const };

export function buildRoom(layout: Partial<Record<Slot, string | null>>, st: RoomState): Scene {
  const s = new Scene(ROOM_N, ROOM_H);
  shell(s, st);
  for (const [slot, key] of Object.entries(layout)) {
    if (!key || !MODELS[key]) continue;
    s.owner = slot;
    MODELS[key](s, st);
  }
  s.owner = undefined;
  return s;
}

export const lightFilter = (st: RoomState) => (l: Light) => l.kind === 'sky' || l.kind === 'neon' || (l.kind === 'lamp' && st.lightsOn) || (l.kind === 'screen' && st.tvOn);

export function renderRoom(scene: Scene, st: RoomState, rot: number, T: number, photo?: CanvasImageSource | null): Rendered {
  return render(scene, {
    T, rot, ambient: ambientFor(st.tod), shade: [1, 0.6, 0.8], ao: 0.34, rim: 0.16, pad: 8,
    lightOn: lightFilter(st),
    images: photo ? [{ img: photo, ...PHOTO_QUAD }] : [],
  });
}

const thumbs = new Map<string, string>();
/** A small picture of one item, for the shop. */
export function itemThumb(key: string): string {
  const hit = thumbs.get(key);
  if (hit) return hit;
  const s = new Scene(ROOM_N, ROOM_H);
  const st: RoomState = { tod: 'night', lightsOn: true, tvOn: true, musicOn: false, trophies: 0 };
  MODELS[key]?.(s, st);
  const r = render(s, { T: 4, ambient: [0.92, 0.9, 1], shade: [1, 0.66, 0.82], ao: 0.3, rim: 0.14, pad: 2, lightOn: () => true });
  const url = r.canvas.toDataURL();
  thumbs.set(key, url);
  return url;
}
