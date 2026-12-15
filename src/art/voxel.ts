// A small voxel renderer for the safehouse: isometric 2:1, painter's order, every block drawn
// pixel by pixel so it stays crisp when scaled up, with soft ambient occlusion, a light rim on
// edges, coloured point lights and glow. It also remembers which thing owns each pixel, so a tap
// on the picture can say what was tapped.

export type RGB = [number, number, number];
export type Side = 'x0' | 'x1' | 'y0' | 'y1';

export interface Voxel {
  x: number; y: number; z: number;
  c: RGB;
  /** gives off light: not darkened, no shadow */
  e?: boolean;
  /** belongs to a wall: hidden when that wall faces the camera */
  sides?: Side[];
  /** hangs on a wall: hidden with it */
  side?: Side;
  /** what a tap on it means */
  owner?: string;
}

export interface Light { x: number; y: number; z: number; c: RGB; r: number; i: number; glow: number; kind: 'lamp' | 'screen' | 'neon' | 'sky'; owner?: string }

export const hex = (c: string): RGB => {
  const h = c.replace('#', '');
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
};
const K = (x: number, y: number, z: number) => (x + 64) * 65536 + (y + 64) * 256 + (z + 64);

type Paint = string | null | ((x: number, y: number, z: number, i: number, j: number, l: number) => string | null);

export class Scene {
  vox = new Map<number, Voxel>();
  lights: Light[] = [];
  /** who owns what is set next */
  owner?: string;
  constructor(public N: number, public H: number) {}
  set(x: number, y: number, z: number, c: string | null, o: Partial<Voxel> = {}) {
    if (c == null) { this.vox.delete(K(x, y, z)); return; }
    this.vox.set(K(x, y, z), { x, y, z, c: hex(c), owner: this.owner, ...o });
  }
  has(x: number, y: number, z: number) { return this.vox.has(K(x, y, z)); }
  box(x: number, y: number, z: number, w: number, d: number, h: number, c: Paint, o?: Partial<Voxel>) {
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) for (let l = 0; l < h; l++)
      this.set(x + i, y + j, z + l, typeof c === 'function' ? c(x + i, y + j, z + l, i, j, l) : c, o);
  }
  clear(x: number, y: number, z: number, w: number, d: number, h: number) { this.box(x, y, z, w, d, h, null); }
  light(x: number, y: number, z: number, color: string, r: number, i: number, glow: number, kind: Light['kind'] = 'lamp') {
    this.lights.push({ x, y, z, c: hex(color), r, i, glow, kind, owner: this.owner });
  }
  /** Paint a little picture from rows of characters onto a wall plane. */
  pixels(rows: string[], at: (col: number, row: number) => [number, number, number], colors: Record<string, string>, o?: Partial<Voxel>) {
    rows.forEach((row, r) => [...row].forEach((ch, col) => {
      if (ch === '.' || ch === ' ') return;
      const [x, y, z] = at(col, rows.length - 1 - r);
      this.set(x, y, z, colors[ch], o);
    }));
  }
}

// ── turning the room ──
export const rotXY = (x: number, y: number, r: number, N: number): [number, number] =>
  r === 0 ? [x, y] : r === 1 ? [N - 1 - y, x] : r === 2 ? [N - 1 - x, N - 1 - y] : [y, N - 1 - x];
/** the same for a point (not a block index) */
export const rotPoint = (x: number, y: number, r: number, N: number): [number, number] =>
  r === 0 ? [x, y] : r === 1 ? [N - y, x] : r === 2 ? [N - x, N - y] : [y, N - x];
export const sideNear = (s: Side, r: number, N: number) => {
  const c = (N - 1) / 2;
  const p = { x0: [0, c], x1: [N - 1, c], y0: [c, 0], y1: [c, N - 1] }[s];
  const [x, y] = rotXY(p[0], p[1], r, N);
  return x === N - 1 || y === N - 1;
};

// ── pixel masks for one block at tile size T: which face, and how far from each face edge ──
interface Px { px: number; py: number; f: 0 | 1 | 2; d: [number, number, number, number] }
const maskCache = new Map<number, Px[]>();
function masks(T: number): Px[] {
  const hit = maskCache.get(T);
  if (hit) return hit;
  const S = Math.sqrt(1.25);
  const out: Px[] = [];
  for (let py = 0; py < 2 * T; py++) for (let px = 0; px < 2 * T; px++) {
    const x = px + 0.5, y = py + 0.5;
    if (Math.abs(x - T) / T + Math.abs(y - T / 2) / (T / 2) <= 1) {
      // top: edges toward x-1, y-1, x+1, y+1
      out.push({ px, py, f: 0, d: [Math.abs(x / 2 + y - T / 2) / S, Math.abs(-x / 2 + y + T / 2) / S, Math.abs(x / 2 + y - 1.5 * T) / S, Math.abs(-x / 2 + y - T / 2) / S] });
    } else if (x < T && y > T / 2 + x / 2 && y < 1.5 * T + x / 2) {
      // the +y face: edges toward x-1, x+1, z+1, z-1
      out.push({ px, py, f: 1, d: [x, T - x, y - (T / 2 + x / 2), 1.5 * T + x / 2 - y] });
    } else if (x >= T && y > 1.5 * T - x / 2 && y < 2.5 * T - x / 2) {
      // the +x face: edges toward y+1, y-1, z+1, z-1
      out.push({ px, py, f: 2, d: [x - T, 2 * T - x, y - (1.5 * T - x / 2), 2.5 * T - x / 2 - y] });
    }
  }
  maskCache.set(T, out);
  return out;
}

const hash = (x: number, y: number, z: number) => {
  let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
};

export interface RenderOpts {
  T: number;
  rot?: number;
  ambient?: RGB;
  /** brightness of the top, +y and +x faces */
  shade?: RGB;
  ao?: number;
  rim?: number;
  jitter?: number;
  pad?: number;
  /** which kinds of light are on */
  lightOn?: (l: Light) => boolean;
  /** pictures to lay on a wall: three corners in room space (top-left, top-right, bottom-left) */
  images?: { img: CanvasImageSource; p0: [number, number, number]; p1: [number, number, number]; p2: [number, number, number]; side?: Side }[];
}

export interface Rendered {
  canvas: HTMLCanvasElement;
  W: number; H: number;
  /** what is at a canvas pixel, if anything */
  pick: (x: number, y: number) => string | undefined;
  /** where a point in the room lands on the canvas */
  toCanvas: (x: number, y: number, z: number) => [number, number];
}

export function render(scene: Scene, opts: RenderOpts): Rendered {
  const { T, rot = 0, ambient = [1, 1, 1], shade = [1, 0.62, 0.8], ao = 0.32, rim = 0.14, jitter = 0.04, pad = 6 } = opts;
  const N = scene.N;
  const list: Voxel[] = [];
  const occ = new Set<number>();
  for (const v of scene.vox.values()) {
    if (v.sides && v.sides.some((s) => sideNear(s, rot, N))) continue;
    if (v.side && sideNear(v.side, rot, N)) continue;
    const [x, y] = rotXY(v.x, v.y, rot, N);
    const r = { ...v, x, y };
    list.push(r);
    occ.add(K(x, y, v.z));
  }
  const has = (x: number, y: number, z: number) => occ.has(K(x, y, z));
  // blocks with all three visible faces covered can't be seen
  const shown = list.filter((v) => !(has(v.x + 1, v.y, v.z) && has(v.x, v.y + 1, v.z) && has(v.x, v.y, v.z + 1)));
  shown.sort((a, b) => (a.x + a.y + a.z) - (b.x + b.y + b.z) || a.z - b.z || a.x - b.x);
  const lights = scene.lights.filter((l) => !opts.lightOn || opts.lightOn(l)).map((l) => {
    const [x, y] = rotPoint(l.x, l.y, rot, N);
    return { ...l, x, y };
  });

  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  for (const v of shown) {
    const sx = (v.x - v.y) * T, sy = (v.x + v.y) * T / 2 - v.z * T;
    if (sx < minX) minX = sx; if (sx + 2 * T > maxX) maxX = sx + 2 * T;
    if (sy < minY) minY = sy; if (sy + 2 * T > maxY) maxY = sy + 2 * T;
  }
  if (!shown.length) { minX = minY = 0; maxX = maxY = 1; }
  const W = Math.ceil(maxX - minX + pad * 2), H = Math.ceil(maxY - minY + pad * 2);
  const ox = -minX + pad, oy = -minY + pad;
  const proj = (x: number, y: number, z: number): [number, number] => [(x - y) * T + T + ox, (x + y) * T / 2 - (z - 1) * T + oy];
  const toCanvas = (x: number, y: number, z: number) => { const [rx, ry] = rotPoint(x, y, rot, N); return proj(rx, ry, z); };

  const vox = document.createElement('canvas'); vox.width = W; vox.height = H;
  const vctx = vox.getContext('2d')!;
  const img = vctx.createImageData(W, H);
  const buf = new Uint32Array(img.data.buffer);
  const ids = new Int16Array(W * H).fill(-1);
  const owners: string[] = [];
  const ownerId = new Map<string, number>();
  const M = masks(T);
  const edgeAO = T * 0.5, rimW = Math.max(1, T * 0.09);

  const shadeFace = (v: Voxel, f: 0 | 1 | 2): RGB => {
    const j = 1 + (hash(v.x, v.y, v.z) - 0.5) * 2 * jitter;
    if (v.e) { const k = (f === 0 ? 1.06 : f === 1 ? 0.9 : 1) * j; return [v.c[0] * k, v.c[1] * k, v.c[2] * k]; }
    const n = f === 0 ? [0, 0, 1] : f === 1 ? [0, 1, 0] : [1, 0, 0];
    const p = f === 0 ? [v.x + 0.5, v.y + 0.5, v.z + 1] : f === 1 ? [v.x + 0.5, v.y + 1, v.z + 0.5] : [v.x + 1, v.y + 0.5, v.z + 0.5];
    const s = shade[f];
    let r = ambient[0] * s, g = ambient[1] * s, b = ambient[2] * s;
    for (const l of lights) {
      const dx = l.x - p[0], dy = l.y - p[1], dz = l.z - p[2];
      const d = Math.hypot(dx, dy, dz) || 1;
      if (d > l.r) continue;
      const lam = Math.max(0, (dx * n[0] + dy * n[1] + dz * n[2]) / d);
      const a = Math.pow(1 - d / l.r, 1.6) * l.i * (0.3 + 0.7 * lam);
      r += l.c[0] / 255 * a; g += l.c[1] / 255 * a; b += l.c[2] / 255 * a;
    }
    return [v.c[0] * r * j, v.c[1] * g * j, v.c[2] * b * j];
  };

  for (const v of shown) {
    const sx = (v.x - v.y) * T + ox, sy = (v.x + v.y) * T / 2 - v.z * T + oy;
    const base = [shadeFace(v, 0), shadeFace(v, 1), shadeFace(v, 2)];
    const { x, y, z } = v;
    const occTop = [has(x - 1, y, z + 1), has(x, y - 1, z + 1), has(x + 1, y, z + 1), has(x, y + 1, z + 1)];
    const rimTop = [!has(x - 1, y, z) && !has(x - 1, y, z + 1), !has(x, y - 1, z) && !has(x, y - 1, z + 1)];
    const occY = [has(x - 1, y + 1, z), has(x + 1, y + 1, z), has(x, y + 1, z + 1), has(x, y + 1, z - 1)];
    const occX = [has(x + 1, y + 1, z), has(x + 1, y - 1, z), has(x + 1, y, z + 1), has(x + 1, y, z - 1)];
    const capped = has(x, y, z + 1);
    let id = -1;
    if (v.owner) {
      id = ownerId.get(v.owner) ?? -1;
      if (id < 0) { id = owners.length; owners.push(v.owner); ownerId.set(v.owner, id); }
    }
    for (const m of M) {
      const X = sx + m.px, Y = sy + m.py;
      if (X < 0 || Y < 0 || X >= W || Y >= H) continue;
      let k = 1;
      const d = m.d;
      if (m.f === 0) {
        if (!v.e) for (let e = 0; e < 4; e++) if (occTop[e]) k -= ao * Math.max(0, 1 - d[e] / edgeAO);
        if (rimTop[0] && d[0] < rimW) k += rim; else if (rimTop[1] && d[1] < rimW) k += rim * 0.7;
      } else {
        const o = m.f === 1 ? occY : occX;
        if (!v.e) for (let e = 0; e < 4; e++) if (o[e]) k -= ao * 0.85 * Math.max(0, 1 - d[e] / edgeAO);
        if (d[2] < rimW * 0.8 && !capped) k += rim * 0.5;
      }
      const c = base[m.f];
      const r = Math.max(0, Math.min(255, c[0] * k)), g = Math.max(0, Math.min(255, c[1] * k)), b = Math.max(0, Math.min(255, c[2] * k));
      buf[Y * W + X] = (255 << 24) | (b << 16) | (g << 8) | r;
      ids[Y * W + X] = id;
    }
  }
  vctx.putImageData(img, 0, 0);

  const canvas = document.createElement('canvas'); canvas.width = W; canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(vox, 0, 0);
  for (const im of opts.images ?? []) {
    if (im.side && sideNear(im.side, rot, N)) continue;
    const [a, b, c] = [toCanvas(...im.p0), toCanvas(...im.p1), toCanvas(...im.p2)];
    const iw = (im.img as HTMLImageElement).naturalWidth || (im.img as HTMLCanvasElement).width;
    const ih = (im.img as HTMLImageElement).naturalHeight || (im.img as HTMLCanvasElement).height;
    if (!iw || !ih) continue;
    ctx.save();
    ctx.setTransform((b[0] - a[0]) / iw, (b[1] - a[1]) / iw, (c[0] - a[0]) / ih, (c[1] - a[1]) / ih, a[0], a[1]);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(im.img, 0, 0);
    ctx.restore();
  }
  // glow from lamps, screens and neon
  ctx.globalCompositeOperation = 'lighter';
  for (const l of lights) {
    if (!l.glow) continue;
    const [gx, gy] = proj(l.x, l.y, l.z);
    const R = l.glow * T;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, R);
    g.addColorStop(0, `rgba(${l.c.join(',')},0.34)`);
    g.addColorStop(0.4, `rgba(${l.c.join(',')},0.1)`);
    g.addColorStop(1, `rgba(${l.c.join(',')},0)`);
    ctx.fillStyle = g;
    ctx.fillRect(gx - R, gy - R, R * 2, R * 2);
  }
  ctx.globalCompositeOperation = 'source-over';

  const pick = (px: number, py: number) => {
    const X = Math.floor(px), Y = Math.floor(py);
    if (X < 0 || Y < 0 || X >= W || Y >= H) return undefined;
    const id = ids[Y * W + X];
    return id >= 0 ? owners[id] : undefined;
  };
  return { canvas, W, H, pick, toCanvas };
}
