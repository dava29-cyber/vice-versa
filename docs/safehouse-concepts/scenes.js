// Three looks for the safehouse, built as voxel dioramas.
import { Scene } from './voxel.js';

const h = (x, y, z = 0) => { let v = (x * 73856093) ^ (y * 19349663) ^ (z * 83492791); v = (v ^ (v >>> 13)) * 1274126177; return ((v ^ (v >>> 16)) >>> 0) / 4294967295; };
const pix = (s, rows, place) => rows.forEach((row, r) => [...row].forEach((ch, c) => { if (ch !== '.') place(c, rows.length - 1 - r, ch); }));

// ─────────────────────────────────────────────────────────────
// A · Golden hour studio: one warm room, chunky pixels, sunset in the window
// ─────────────────────────────────────────────────────────────
export function studio() {
  const N = 20, H = 12, s = new Scene(N, H);
  s.room({
    slab: (x, y, z) => z === -1 ? '#5a4178' : ((x + (z % 2 ? 1 : 0)) % 2 ? '#2f2145' : '#36274f'),
    floor: (x, y) => {
      const row = Math.floor(y / 2);
      if ((x + row * 5) % 8 === 0) return '#7d5236';
      return ['#b07d52', '#a2714a', '#b88658'][row % 3];
    },
    wall: (x, y, z, sides) => {
      if (z === H) return '#2b1d3d';
      if (z <= 2) return z === 2 ? '#7d5fae' : '#4b3573';
      const u = sides.includes('x0') || sides.includes('x1') ? y : x;
      return u % 3 === 0 ? '#6c4f98' : '#61468a';
    },
  });
  const X0 = { sides: ['x0'] }, Y0 = { sides: ['y0'] };
  // window with the city at sunset
  for (let y = 7; y <= 12; y++) for (let z = 4; z <= 9; z++) s.set(0, y, z, '#efe0c7', X0);
  const sky = ['#ffc27a', '#ff9a7a', '#e06aa6', '#7d5cc6'];
  for (let y = 8; y <= 11; y++) for (let z = 5; z <= 8; z++) {
    const city = (z === 5 && y !== 9) || (z === 6 && y === 8) || (z === 6 && y === 11);
    s.set(0, y, z, city ? (h(y, z) > 0.5 ? '#3b2457' : '#452a63') : sky[z - 5], { ...X0, e: true });
  }
  s.set(0, 10, 5, '#ffd36a', { ...X0, e: true });
  s.box(1, 7, 4, 1, 6, 1, '#efe0c7', { side: 'x0' }); // sill
  for (let z = 4; z <= 10; z++) { s.set(1, 6, z, z % 2 ? '#b8344f' : '#a02a45', { side: 'x0' }); s.set(1, 13, z, z % 2 ? '#a02a45' : '#b8344f', { side: 'x0' }); }
  s.box(1, 6, 11, 1, 8, 1, '#d9b26a', { side: 'x0' });
  // fairy lights along the top of both walls
  for (let i = 1; i < N - 1; i += 2) { s.set(0, i, 11, '#ffe39a', { ...X0, e: true }); s.set(i, 0, 11, '#ffe39a', { ...Y0, e: true }); }

  // bed in the corner
  s.box(12, 1, 1, 6, 1, 5, (x, y, z) => z === 5 ? '#93603f' : '#7a4a33');
  s.box(12, 2, 1, 6, 7, 1, '#6a3f2b');
  s.box(12, 2, 2, 6, 7, 1, '#f1ecf7');
  s.box(12, 4, 3, 6, 5, 1, (x, y) => y === 4 ? '#f6c6d3' : y === 6 ? '#ff8fab' : '#e2557a');
  s.box(12, 2, 3, 2, 2, 1, '#ffffff'); s.box(15, 2, 3, 2, 2, 1, '#ffffff');
  // poster above the bed
  pix(s, ['GGGG', 'GPPG', 'GSSG', 'GKKG', 'GGGG'], (c, r, ch) => s.set(13 + c, 1, 6 + r, { G: '#d9b26a', P: '#ff7d9b', S: '#ffc27a', K: '#3b2457' }[ch], { side: 'y0' }));
  // nightstand + lamp
  s.box(18, 1, 1, 1, 2, 2, '#7a4a33');
  s.set(18, 1, 3, '#d9b26a');
  s.box(18, 1, 4, 1, 1, 2, '#ffd59a', { e: true });
  s.light(18.5, 1.8, 5, '#ffb35c', 9, 1.1, 5);

  // TV corner
  s.box(2, 1, 1, 6, 2, 2, (x, y, z) => z === 2 ? '#4b3b6e' : '#3a2d55');
  for (let x = 2; x <= 7; x++) for (let z = 3; z <= 6; z++) {
    const edge = x === 2 || x === 7 || z === 3 || z === 6;
    s.set(x, 1, z, edge ? '#15121f' : ['#5fd0ff', '#7b8cff'][z - 4], edge ? {} : { e: true });
  }
  s.light(4.8, 3, 5, '#6ab8ff', 7, 0.8, 4);
  // trophies on a shelf
  s.box(1, 2, 8, 1, 4, 1, '#7a4a33', { side: 'x0' });
  [[2, '#f2c14e'], [3, '#d7dbe6'], [4, '#f2c14e'], [5, '#e0a06a']].forEach(([y, c]) => s.set(1, y, 9, c, { side: 'x0' }));
  // the safe
  s.box(9, 1, 1, 2, 2, 2, '#d4a93a'); s.set(10, 2, 2, '#8a6a20');

  // rug, table, two mugs
  for (let x = 2; x <= 8; x++) for (let y = 3; y <= 7; y++) {
    const edge = x === 2 || x === 8 || y === 3 || y === 7;
    const mid = Math.abs(x - 5) + Math.abs(y - 5) <= 1;
    s.set(x, y, 0, edge ? '#b8365e' : mid ? '#ffd0dc' : '#e0648a');
  }
  s.box(4, 4, 1, 3, 2, 1, '#93603f');
  s.set(4, 4, 2, '#ffffff'); s.set(6, 5, 2, '#ff8fab');
  // the couch, seen from behind like you just walked in
  s.box(2, 8, 1, 6, 2, 1, '#c98a2c');
  s.box(3, 8, 2, 4, 2, 1, '#e5aa45');
  s.box(2, 10, 1, 6, 1, 4, (x, y, z) => z === 4 ? '#e5b050' : '#d49a37');
  s.box(2, 8, 2, 1, 2, 2, '#d49a37'); s.box(7, 8, 2, 1, 2, 2, '#d49a37');
  s.set(3, 9, 3, '#46b7a8');
  // floor lamp
  s.box(9, 10, 1, 1, 1, 5, '#2b2238');
  s.set(9, 10, 6, '#ffe1a6', { e: true });
  s.light(9.5, 10.5, 6.5, '#ffc27a', 8, 0.9, 4);
  // records + plant along the wall
  s.box(1, 14, 1, 2, 2, 2, '#7a4a33');
  s.set(2, 14, 1, '#e2557a'); s.set(2, 15, 1, '#46b7a8'); s.set(2, 14, 2, '#ffd166');
  s.box(1, 14, 3, 2, 2, 1, '#20192e'); s.set(2, 15, 3, '#e2557a');
  s.box(1, 16, 1, 2, 2, 2, (x, y, z) => z === 2 ? '#d9784f' : '#c4663f');
  [[1, 16, 3], [2, 17, 3], [1, 17, 4], [2, 16, 4], [1, 16, 5], [2, 17, 5], [1, 17, 6], [2, 16, 3], [1, 15, 4], [2, 18, 4]].forEach(([x, y, z], i) => s.set(x, y, z, i % 3 ? '#4caf6e' : '#2f8f57'));
  // arcade cabinet
  s.box(16, 12, 1, 2, 2, 7, '#3b2a6b');
  s.box(16, 13, 5, 2, 1, 2, '#5ef2c1', { e: true });
  s.box(16, 13, 4, 2, 1, 1, '#20192e'); s.set(17, 13, 4, '#ff5fa2', { e: true });
  s.box(16, 13, 7, 2, 1, 1, '#ff5fa2', { e: true });
  for (let z = 2; z <= 6; z++) s.set(17, 12, z, z % 2 ? '#ff5fa2' : '#3b2a6b', z % 2 ? { e: true } : {});
  s.light(17, 14.6, 5.5, '#5ef2c1', 5, 0.7, 3);
  // sun through the window, always on
  s.lights.push({ x: 3, y: 9.5, z: 7, c: [255, 164, 92], r: 13, i: 0.9, glow: 6, always: true });
  return { scene: s, opts: { T: 4, ambient: [0.62, 0.54, 0.7], shade: [1, 0.6, 0.78], ao: 0.3, rim: 0.12 }, pixel: true };
}

// ─────────────────────────────────────────────────────────────
// B · Brooklyn toy box: big soft blocks, daylight, the room sits on its building
// ─────────────────────────────────────────────────────────────
export function toybox() {
  const N = 12, H = 8, s = new Scene(N, H);
  s.room({
    slabDepth: 4,
    slab: (x, y, z) => z === -1 ? '#f3e7d8' : ((x + y + z) % 2 ? '#c95f48' : '#b9533f'),
    floor: (x, y) => (y % 2 ? '#ecca9c' : '#e2bd8d'),
    wall: (x, y, z) => z === H ? '#fff6e9' : z <= 2 ? '#86d6b6' : '#aee8d1',
  });
  // windows of the flat below, on the outside of the building
  for (const y of [2, 3, 7, 8]) for (const z of [-3, -2]) s.set(N - 1, y, z, z === -2 ? '#cfeeff' : '#9fd8ff', { e: true });
  for (const x of [2, 3, 7, 8]) for (const z of [-3, -2]) s.set(x, N - 1, z, z === -2 ? '#cfeeff' : '#9fd8ff', { e: true });
  const X0 = { sides: ['x0'] }, Y0 = { sides: ['y0'] };
  // window
  for (let y = 4; y <= 8; y++) for (let z = 3; z <= 7; z++) s.set(0, y, z, '#ffffff', X0);
  for (let y = 5; y <= 7; y++) for (let z = 4; z <= 6; z++) s.set(0, y, z, z === 6 ? '#bfe6ff' : '#9fd8ff', { ...X0, e: true });
  s.set(0, 6, 6, '#ffffff', { ...X0, e: true });
  s.box(1, 4, 3, 1, 5, 1, '#ffffff', { side: 'x0' });
  s.set(1, 5, 4, '#ff8fab', { side: 'x0' }); s.set(1, 7, 4, '#ffd166', { side: 'x0' });
  // kitchenette
  s.box(1, 1, 1, 4, 1, 2, (x, y, z) => z === 2 ? '#ffffff' : '#ffd6a5');
  s.box(1, 1, 5, 4, 1, 1, '#ffd6a5', { side: 'y0' });
  s.set(2, 1, 3, '#ef476f'); s.set(4, 1, 3, '#ffd166');
  // bed + cat
  s.box(6, 1, 1, 5, 1, 3, (x, y, z) => z === 3 ? '#f7b267' : '#f2a65a');
  s.box(6, 2, 1, 5, 4, 1, '#e8955a');
  s.box(6, 2, 2, 5, 4, 1, '#fffaf2');
  s.box(6, 3, 3, 5, 3, 1, (x, y) => y === 3 ? '#ffd1c7' : '#ff8a7a');
  s.box(7, 2, 3, 1, 1, 1, '#ffffff'); s.box(9, 2, 3, 1, 1, 1, '#ffffff');
  s.box(8, 4, 4, 2, 1, 1, '#ff9f43'); s.set(9, 4, 5, '#ffb066'); s.set(7, 4, 4, '#e88a30');
  // pixel heart above the bed
  pix(s, ['P.P', 'PPP', '.P.'], (c, r) => s.set(7 + c, 1, 5 + r, '#ff5f8a', { side: 'y0' }));
  // sofa under the window
  s.box(1, 3, 1, 2, 6, 1, '#ff7f6e');
  s.box(2, 4, 2, 1, 4, 1, '#ff9e8f');
  s.box(1, 3, 2, 1, 6, 1, '#ff7f6e'); s.box(1, 3, 2, 2, 1, 1, '#ff7f6e'); s.box(1, 8, 2, 2, 1, 1, '#ff7f6e');
  // round rug and table
  for (let x = 3; x <= 8; x++) for (let y = 4; y <= 9; y++) {
    const d = Math.hypot(x - 5.5, y - 6.5);
    if (d < 2.9) s.set(x, y, 0, d < 1.4 ? '#ffe08a' : '#ffd166');
  }
  s.box(5, 6, 1, 2, 2, 1, '#ffffff');
  s.set(5, 6, 2, '#7bdff2');
  // big plant
  s.box(1, 10, 1, 1, 1, 2, (x, y, z) => z === 2 ? '#ffffff' : '#f4f1ea');
  s.set(1, 10, 3, '#3f9c5d'); s.set(1, 10, 4, '#3f9c5d');
  [[1, 9, 4], [2, 10, 5], [1, 10, 6], [1, 9, 6], [2, 10, 3]].forEach(([x, y, z], i) => s.set(x, y, z, i % 2 ? '#4caf6e' : '#6fcf87'));
  // a little floor lamp by the bed
  s.set(10, 7, 1, '#3a3a4a'); s.set(10, 7, 2, '#3a3a4a'); s.set(10, 7, 3, '#fff1c7', { e: true });
  s.lights.push({ x: 4, y: 6.5, z: 9, c: [255, 245, 225], r: 14, i: 0.35, always: true });
  return { scene: s, opts: { T: 26, ambient: [1.02, 1, 1], shade: [1, 0.74, 0.87], ao: 0.42, rim: 0.1, jitter: 0.015, pad: 40 }, pixel: false };
}

// ─────────────────────────────────────────────────────────────
// C · Neon penthouse: the whole flat at night, rooms you can peek into
// ─────────────────────────────────────────────────────────────
export function penthouse() {
  const N = 28, H = 12, s = new Scene(N, H);
  s.room({
    slab: (x, y, z) => z === -1 ? '#4b3f6e' : (x + y) % 4 === 0 ? '#251c3a' : '#1d162e',
    floor: (x, y) => {
      if (x <= 10 && y <= 11) return (x + y) % 2 ? '#4b2d63' : '#51336b';
      if (x >= 12 && y <= 9) return (x + y) % 2 ? '#e7e1f2' : '#2b2540';
      return h(x, y) > 0.7 ? '#463e60' : '#3d3654';
    },
    wall: (x, y, z, sides) => {
      if (z === H) return '#6a58a0';
      const u = sides.includes('x0') ? y : x;
      return u % 4 === 0 ? '#352a52' : '#2a2140';
    },
  });
  const X0 = { sides: ['x0'] }, Y0 = { sides: ['y0'] };
  const night = (u, z) => {
    const r = h(u, z, 7);
    return r > 0.86 ? '#ffd76a' : r > 0.8 ? '#ff5fa2' : z > 8 ? '#1b1640' : (h(Math.floor(u / 2), 3) * 6 + 4 > z ? '#120e2a' : '#221a4d');
  };
  // bedroom window and the long kitchen window
  for (let y = 2; y <= 9; y++) for (let z = 3; z <= 10; z++) {
    const frame = y === 2 || y === 9 || z === 3 || z === 10;
    s.set(0, y, z, frame ? '#8a7fb0' : night(y, z), frame ? X0 : { ...X0, e: true });
  }
  for (let x = 12; x <= 23; x++) for (let z = 5; z <= 10; z++) {
    const frame = x === 12 || x === 23 || z === 5 || z === 10;
    s.set(x, 0, z, frame ? '#8a7fb0' : night(x, z), frame ? Y0 : { ...Y0, e: true });
  }
  // partition between bedroom and the rest, with a doorway
  s.box(11, 1, 1, 1, 11, 6, (x, y, z) => z === 6 ? '#4a3c70' : '#2f2547');
  s.clear(11, 5, 1, 1, 3, 4);
  // bed under a neon heart
  s.box(3, 1, 1, 6, 1, 4, (x, y, z) => z === 4 ? '#ff4f9a' : '#1d1830');
  s.box(3, 2, 1, 6, 6, 1, '#2a2240');
  s.box(3, 2, 2, 6, 6, 1, '#e9e4f5');
  s.box(3, 4, 3, 6, 4, 1, (x, y) => y === 5 ? '#ff7ab6' : '#d9367f');
  s.box(3, 2, 3, 2, 2, 1, '#ffffff'); s.box(6, 2, 3, 2, 2, 1, '#ffffff');
  pix(s, ['.XX.XX.', 'XXXXXXX', 'XXXXXXX', '.XXXXX.', '..XXX..', '...X...'], (c, r) => s.set(2 + c, 1, 6 + r, '#ff4f9a', { side: 'y0', e: true }));
  s.light(5.5, 2.4, 8.5, '#ff4f9a', 11, 1.1, 9);
  s.box(9, 1, 1, 1, 2, 2, '#1d1830'); s.set(9, 1, 3, '#ffd38a', { e: true });
  s.light(9.5, 1.5, 3.5, '#ffc27a', 5, 0.7, 3);
  // kitchen
  s.box(12, 1, 1, 12, 2, 3, (x, y, z) => z === 3 ? '#ecebf5' : '#2c2547');
  s.box(16, 1, 3, 2, 2, 1, '#111018'); s.set(16, 2, 3, '#ff5a3c', { e: true });
  s.set(20, 2, 3, '#9aa3b8');
  for (let x = 12; x <= 23; x++) s.set(x, 2, 1, '#43e8ff', { e: true });
  s.box(24, 1, 1, 3, 2, 8, (x, y, z) => z === 5 ? '#8a93ab' : '#b3bcd1');
  s.box(15, 6, 1, 7, 2, 3, (x, y, z) => z === 3 ? '#ecebf5' : '#3b2f5e');
  for (const x of [16, 18, 20]) { s.set(x, 9, 1, '#1d1830'); s.set(x, 9, 2, '#ff4f9a'); }
  s.light(18.5, 7, 7, '#ffd9a0', 9, 0.9, 5);
  // living room: TV wall, sofa, rug
  s.box(1, 15, 1, 2, 10, 2, '#1d1830');
  for (let y = 15; y <= 24; y++) s.set(2, y, 1, '#43e8ff', { e: true });
  for (let y = 16; y <= 23; y++) for (let z = 4; z <= 8; z++) {
    const edge = y === 16 || y === 23 || z === 4 || z === 8;
    s.set(1, y, z, edge ? '#0d0b14' : ['#ff5fa2', '#c06bff', '#7b8cff', '#5fd0ff'][z - 5] || '#5fd0ff', edge ? { side: 'x0' } : { side: 'x0', e: true });
  }
  s.light(3, 19.5, 6, '#9a7bff', 9, 0.9, 6);
  for (let x = 3; x <= 5; x++) for (let y = 16; y <= 23; y++) s.set(x, y, 0, x === 3 || x === 5 || y === 16 || y === 23 ? '#1fb5c9' : '#25707f');
  s.box(3, 18, 1, 2, 4, 1, '#ecebf5');
  s.box(6, 16, 1, 3, 9, 1, '#5a33b8');
  s.box(6, 17, 2, 2, 7, 1, '#7d55e0');
  s.box(8, 16, 2, 1, 9, 3, '#6b3fd1');
  s.box(6, 16, 2, 2, 1, 2, '#6b3fd1'); s.box(6, 24, 2, 2, 1, 2, '#6b3fd1');
  // pool table under a warm lamp
  s.box(15, 15, 1, 7, 5, 2, '#3b2216');
  s.box(15, 15, 3, 7, 5, 1, (x, y) => x === 15 || x === 21 || y === 15 || y === 19 ? '#6a3c22' : '#1f9e6e');
  s.set(17, 17, 4, '#ffffff'); s.set(19, 16, 4, '#ff4f9a'); s.set(19, 18, 4, '#ffd166');
  s.light(18.5, 17.5, 8, '#ffe7a8', 8, 0.9, 5);
  // arcade + tall plant
  s.box(24, 23, 1, 2, 2, 7, '#24183f');
  s.box(24, 24, 5, 2, 1, 2, '#5ef2c1', { e: true });
  s.box(24, 24, 7, 2, 1, 1, '#ff4f9a', { e: true });
  s.light(25, 26, 6, '#5ef2c1', 5, 0.7, 3);
  s.box(25, 12, 1, 2, 2, 2, '#e7e1f2');
  [[25, 12, 3], [26, 13, 3], [25, 13, 4], [26, 12, 5], [25, 12, 6], [26, 13, 6], [25, 13, 7], [26, 12, 4]].forEach(([x, y, z], i) => s.set(x, y, z, i % 2 ? '#2f8f57' : '#4caf6e'));
  s.lights.push({ x: 2, y: 6, z: 8, c: [122, 162, 255], r: 10, i: 0.5, always: true });
  return { scene: s, opts: { T: 4, ambient: [0.34, 0.32, 0.52], shade: [1, 0.6, 0.8], ao: 0.34, rim: 0.16, pad: 10 }, pixel: true, skyline: true };
}
