/** V's look: a voxel bust drawn with the safehouse engine, on the same night tile as the Phone's app icons.
 *  Only a picture: the look is never sent to the model. Seven presets to start from; the default
 *  is Mike (the owner's pick), every part changeable. */
import { Scene, render } from './voxel';

export type VForm = 'female' | 'male' | 'neutral';

export interface VLook {
  name: string;
  form: VForm;
  skin: number;
  hair: number;
  hairColor: number;
  outfit: number;
  accessory: number;
  neon: number;
  preset?: string;
}

export const SKINS = ['#f6d7c3', '#eec1a0', '#dba57f', '#c68a62', '#a86f4c', '#8a5639', '#6b3f2a', '#4a2a1c'];
export const HAIRS = ['short', 'buzz', 'bob', 'long', 'curly', 'bun', 'mohawk', 'shaved'] as const;
export const HAIR_COLORS = ['#1d1822', '#3b2619', '#6b4325', '#8e3b1f', '#d9b25f', '#ece3cf', '#9a98a6', '#ff6fb1', '#5ef2e6', '#9b6bff'];
export const OUTFITS = ['jacket', 'blazer', 'hoodie', 'shirt', 'leather', 'bomber'] as const;
export const ACCESSORIES = ['none', 'glasses', 'headset', 'chain', 'cap', 'earring'] as const;
export const NEONS = ['#5ef2e6', '#ffd23f', '#ff6fb1', '#b07cff', '#ff9a3c', '#6fc8ff'];

export const V_PRESETS: { id: string; look: VLook }[] = [
  { id: 'mike', look: { name: 'Mike', form: 'male', skin: 1, hair: 0, hairColor: 1, outfit: 0, accessory: 0, neon: 0 } },
  { id: 'classic', look: { name: 'V', form: 'neutral', skin: 2, hair: 0, hairColor: 0, outfit: 0, accessory: 0, neon: 0 } },
  { id: 'concierge', look: { name: 'V', form: 'male', skin: 4, hair: 0, hairColor: 1, outfit: 1, accessory: 2, neon: 1 } },
  { id: 'nightowl', look: { name: 'V', form: 'female', skin: 1, hair: 2, hairColor: 0, outfit: 2, accessory: 1, neon: 2 } },
  { id: 'botanist', look: { name: 'V', form: 'neutral', skin: 5, hair: 4, hairColor: 2, outfit: 3, accessory: 0, neon: 3 } },
  { id: 'fixer', look: { name: 'V', form: 'male', skin: 6, hair: 7, hairColor: 0, outfit: 4, accessory: 3, neon: 4 } },
  { id: 'skyline', look: { name: 'V', form: 'female', skin: 3, hair: 3, hairColor: 3, outfit: 5, accessory: 4, neon: 5 } },
];

export const DEFAULT_LOOK: VLook = { ...V_PRESETS[0].look, preset: 'mike' };

const clampIdx = (n: unknown, len: number, d: number) => (Number.isInteger(n) && (n as number) >= 0 && (n as number) < len ? n as number : d);

/** A saved look, checked: anything unknown falls back to the default (Mike). Safe for data from the database. */
export function parseLook(raw: unknown): VLook {
  const l = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_LOOK;
  const name = typeof l.name === 'string' ? l.name.replace(/[\r\n\t]/g, ' ').trim().slice(0, 20) : '';
  return {
    name: name || d.name,
    form: l.form === 'female' || l.form === 'male' || l.form === 'neutral' ? l.form : d.form,
    skin: clampIdx(l.skin, SKINS.length, d.skin),
    hair: clampIdx(l.hair, HAIRS.length, d.hair),
    hairColor: clampIdx(l.hairColor, HAIR_COLORS.length, d.hairColor),
    outfit: clampIdx(l.outfit, OUTFITS.length, d.outfit),
    accessory: clampIdx(l.accessory, ACCESSORIES.length, d.accessory),
    neon: clampIdx(l.neon, NEONS.length, d.neon),
    ...(typeof l.preset === 'string' && V_PRESETS.some((p) => p.id === l.preset) ? { preset: l.preset } : {}),
  };
}

/** A random look, for the dice button. `rand` is injectable for tests. */
export function randomLook(name: string, rand: () => number = Math.random): VLook {
  const pick = (n: number) => Math.floor(rand() * n);
  const forms: VForm[] = ['female', 'male', 'neutral'];
  return { name, form: forms[pick(3)], skin: pick(SKINS.length), hair: pick(HAIRS.length), hairColor: pick(HAIR_COLORS.length), outfit: pick(OUTFITS.length), accessory: pick(ACCESSORIES.length), neon: pick(NEONS.length) };
}

const E = { e: true } as const;
const N = 12;

function shade(c: string, f: number): string {
  const n = parseInt(c.slice(1), 16);
  const ch = (s: number) => Math.max(0, Math.min(255, Math.round(((n >> s) & 255) * f)));
  return '#' + [16, 8, 0].map((s) => ch(s).toString(16).padStart(2, '0')).join('');
}

/** Builds the bust. The face looks at the camera's +y side; the +x side is the visible cheek. */
export function vScene(look: VLook): Scene {
  const s = new Scene(N, 17);
  const neon = NEONS[look.neon];
  const skin = SKINS[look.skin];
  const hairC = HAIR_COLORS[look.hairColor];
  const hairD = shade(hairC, 0.78);

  // the night tile with a neon kerb, like the Phone's app icons
  s.box(0, 0, 0, N, N, 1, (x, y) => (x === N - 1 || y === N - 1 ? neon : (x + y) % 5 === 0 ? '#2e2357' : '#251c4a'));
  for (let i = 1; i < N - 1; i += 3) { s.set(i, N - 1, 0, neon, E); s.set(N - 1, i, 0, neon, E); }

  // shoulders and chest: x 2..9, y 3..8, z 1..4
  const outfit = OUTFITS[look.outfit];
  const base = { jacket: '#2b2440', blazer: '#3b3f63', hoodie: '#4a3a7a', shirt: '#e9e4f2', leather: '#1b1820', bomber: '#3f5a46' }[outfit];
  s.box(2, 3, 1, 8, 6, 4, (x, y, z, i, j, l) => {
    if (outfit === 'bomber' && l === 0) return '#2b3a2f';                          // ribbed hem
    if (outfit === 'shirt' && j === 5 && i === 4 && l % 2 === 1) return '#b9b2c9';    // buttons
    if (outfit === 'leather' && j === 5 && i === 4) return '#8a8796';                // zip
    if (outfit === 'blazer' && j === 5 && (i === 3 || i === 4) && l >= 2) return i === 3 ? '#f2eef8' : '#c9354f'; // shirt and tie
    return (i + l) % 4 === 0 ? shade(base, 0.9) : base;
  });
  // collar or hood
  if (outfit === 'jacket') s.box(3, 4, 5, 6, 4, 1, (x, y, z, i, j) => (i === 0 || i === 5 || j === 0 ? '#3a3157' : null));
  if (outfit === 'hoodie') s.box(3, 2, 4, 6, 2, 5, (x, y, z, i, j, l) => (l < 4 || i === 0 || i === 5 ? '#3d2f68' : null));
  if (outfit === 'bomber') s.box(4, 7, 5, 4, 2, 1, '#2b3a2f');
  // a neon stripe on the shoulder: the character's colour
  s.box(9, 4, 3, 1, 4, 1, neon, E);

  // neck and head: head x 3..8, y 3..8, z 6..11; face on y = 8
  s.box(5, 5, 5, 2, 2, 1, shade(skin, 0.86));
  s.box(3, 3, 6, 6, 6, 6, skin);
  const eye = '#20182c';
  s.set(4, 8, 9, eye); s.set(7, 8, 9, eye);
  s.set(4, 8, 10, shade(hairC, 0.9)); s.set(7, 8, 10, shade(hairC, 0.9));   // brows
  s.set(5, 8, 8, shade(skin, 0.9));                                         // nose shadow
  s.set(5, 8, 7, look.form === 'female' ? '#c9606f' : shade(skin, 0.72));
  s.set(6, 8, 7, look.form === 'female' ? '#c9606f' : shade(skin, 0.72));
  if (look.form === 'male') for (let x = 3; x <= 8; x++) s.set(x, 8, 6, shade(skin, 0.8)); // jaw line
  s.set(8, 6, 8, shade(skin, 0.9));                                         // ear

  // hair
  const hair = HAIRS[look.hair];
  const top = (z: number) => s.box(3, 3, z, 6, 6, 1, (x, y, zz, i, j) => ((i + j) % 3 === 0 ? hairD : hairC));
  const back = (z0: number, z1: number) => s.box(3, 3, z0, 6, 1, z1 - z0 + 1, (x, y, z, i) => (i % 2 ? hairD : hairC));
  const sides = (z0: number, z1: number) => { s.box(3, 3, z0, 1, 6, z1 - z0 + 1, hairC); s.box(8, 3, z0, 1, 5, z1 - z0 + 1, hairD); };
  if (hair === 'short') { top(12); back(8, 11); s.box(3, 8, 11, 6, 1, 1, hairC); }
  if (hair === 'buzz') { s.box(3, 3, 12, 6, 6, 1, hairD); }
  if (hair === 'bob') { top(12); back(7, 11); sides(7, 11); s.box(3, 8, 11, 6, 1, 1, hairC); }
  if (hair === 'long') { top(12); back(3, 11); sides(4, 11); s.box(2, 4, 3, 1, 4, 6, hairC); s.box(9, 4, 4, 1, 3, 5, hairD); s.box(3, 8, 11, 6, 1, 1, hairC); }
  if (hair === 'curly') {
    s.box(2, 2, 11, 8, 7, 2, (x, y, z, i, j, l) => ((i + j + l) % 2 ? hairC : hairD));
    s.box(3, 3, 13, 6, 5, 1, (x, y, z, i, j) => ((i + j) % 2 ? hairC : hairD));
    s.box(2, 2, 8, 1, 6, 3, hairC); s.box(9, 2, 8, 1, 5, 3, hairD);
  }
  if (hair === 'bun') { top(12); back(8, 11); s.box(5, 3, 13, 2, 2, 2, hairD); }
  if (hair === 'mohawk') { s.box(5, 3, 12, 2, 6, 2, hairC); s.box(5, 3, 14, 2, 4, 1, hairD); }
  if (hair === 'shaved') { s.box(3, 3, 11, 6, 6, 1, (x, y, z, i, j) => (j === 5 ? skin : shade(skin, 0.88))); }

  // accessory
  const acc = ACCESSORIES[look.accessory];
  if (acc === 'glasses') { for (let x = 3; x <= 8; x++) s.set(x, 9, 9, x === 4 || x === 7 ? '#cfe9ff' : '#20182c', x === 4 || x === 7 ? E : {}); s.set(9, 7, 9, '#20182c'); s.set(9, 8, 9, '#20182c'); }
  if (acc === 'headset') { s.box(9, 5, 7, 1, 2, 3, '#20182c'); s.set(9, 7, 7, '#20182c'); s.set(8, 9, 7, neon, E); }
  if (acc === 'chain') { for (let x = 4; x <= 7; x++) s.set(x, 9, x === 4 || x === 7 ? 4 : 3, '#ffd23f', E); }
  if (acc === 'cap') { s.box(3, 3, 12, 6, 6, 2, (x, y, z, i, j, l) => (l === 0 && j === 5 ? neon : '#2b2440'), {}); s.box(3, 9, 12, 6, 2, 1, '#231d36'); for (let x = 3; x <= 8; x++) s.set(x, 8, 12, neon, E); }
  if (acc === 'earring') { s.set(9, 6, 7, '#ffd23f', E); }

  s.light(10, 10, 7, neon, 7, 0.75, 0.5, 'neon');
  return s;
}

const cache = new Map<string, string>();

/** The bust as a picture (data URL), cached by look. `T` is the size of a voxel in pixels. */
export function vAvatarUrl(look: VLook, T = 6): string {
  const key = JSON.stringify([look.form, look.skin, look.hair, look.hairColor, look.outfit, look.accessory, look.neon, T]);
  const hit = cache.get(key);
  if (hit) return hit;
  const r = render(vScene(look), { T, ambient: [0.9, 0.88, 1], shade: [1, 0.66, 0.82], ao: 0.3, rim: 0.18, pad: 2, lightOn: () => true });
  const url = r.canvas.toDataURL();
  if (cache.size > 80) cache.clear();
  cache.set(key, url);
  return url;
}

/** Just the head and shoulders, square: for small avatars, where the whole tile would make the face a speck. */
export function vFaceUrl(look: VLook, size = 96): string {
  const key = 'face' + JSON.stringify([look.form, look.skin, look.hair, look.hairColor, look.outfit, look.accessory, look.neon, size]);
  const hit = cache.get(key);
  if (hit) return hit;
  const r = render(vScene(look), { T: 8, ambient: [0.9, 0.88, 1], shade: [1, 0.66, 0.82], ao: 0.3, rim: 0.18, pad: 2, lightOn: () => true });
  const pts: [number, number][] = [];
  for (const x of [2, 10]) for (const y of [2, 10]) for (const z of [4, 15]) pts.push(r.toCanvas(x, y, z));
  const xs = pts.map((p) => p[0]), ys = pts.map((p) => p[1]);
  const cx = (Math.min(...xs) + Math.max(...xs)) / 2, cy = (Math.min(...ys) + Math.max(...ys)) / 2;
  const side = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)) * 0.82;
  const out = document.createElement('canvas');
  out.width = out.height = size;
  const g = out.getContext('2d')!;
  g.imageSmoothingEnabled = false;
  g.drawImage(r.canvas, cx - side / 2, cy - side / 2, side, side, 0, 0, size, size);
  const url = out.toDataURL();
  if (cache.size > 80) cache.clear();
  cache.set(key, url);
  return url;
}
