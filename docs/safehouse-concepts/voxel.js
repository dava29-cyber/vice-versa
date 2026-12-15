// A tiny voxel diorama renderer for the safehouse concepts.
// Isometric 2:1, painter's order, per-pixel faces so blocks stay crisp at any size,
// soft ambient occlusion, rim light on edges, coloured point lights and glow.

const hex = (c) => { c = c.replace('#', ''); return [parseInt(c.slice(0, 2), 16), parseInt(c.slice(2, 4), 16), parseInt(c.slice(4, 6), 16)]; };
const K = (x, y, z) => `${x},${y},${z}`;

export class Scene {
  constructor(N, H) { this.N = N; this.H = H; this.vox = new Map(); this.lights = []; }
  set(x, y, z, c, o = {}) {
    if (c == null) { this.vox.delete(K(x, y, z)); return; }
    this.vox.set(K(x, y, z), { x, y, z, c: typeof c === 'string' ? hex(c) : c, ...o });
  }
  get(x, y, z) { return this.vox.get(K(x, y, z)); }
  box(x, y, z, w, d, h, c, o) {
    for (let i = 0; i < w; i++) for (let j = 0; j < d; j++) for (let l = 0; l < h; l++)
      this.set(x + i, y + j, z + l, typeof c === 'function' ? c(x + i, y + j, z + l, i, j, l) : c, o);
  }
  clear(x, y, z, w, d, h) { this.box(x, y, z, w, d, h, null); }
  light(x, y, z, color, r, i = 1, glow = 0) { this.lights.push({ x, y, z, c: hex(color), r, i, glow }); }
  /** Floor slab, floor and four walls; the two walls nearest the camera are hidden when drawn. */
  room({ floor, wall, slab, slabDepth = 3 }) {
    const { N, H } = this;
    this.box(0, 0, -slabDepth, N, N, slabDepth, slab);
    this.box(0, 0, 0, N, N, 1, floor);
    for (let x = 0; x < N; x++) for (let y = 0; y < N; y++) {
      const sides = [];
      if (x === 0) sides.push('x0'); if (x === N - 1) sides.push('x1');
      if (y === 0) sides.push('y0'); if (y === N - 1) sides.push('y1');
      if (!sides.length) continue;
      for (let z = 1; z <= H; z++) this.set(x, y, z, wall(x, y, z, sides), { sides });
    }
  }
}

const rotXY = (x, y, r, N) => r === 0 ? [x, y] : r === 1 ? [N - 1 - y, x] : r === 2 ? [N - 1 - x, N - 1 - y] : [y, N - 1 - x];
const rotLight = (l, r, N) => { const [x, y] = rotXY(l.x - 0.5, l.y - 0.5, r, N); return { ...l, x: x + 0.5, y: y + 0.5 }; };
const sideNear = (s, r, N) => {
  const c = (N - 1) / 2;
  const p = { x0: [0, c], x1: [N - 1, c], y0: [c, 0], y1: [c, N - 1] }[s];
  const [x, y] = rotXY(p[0], p[1], r, N);
  return x === N - 1 || y === N - 1;
};

// ── pixel masks for one cube at tile size T: face, and distance to each face edge ──
const maskCache = new Map();
function masks(T) {
  if (maskCache.has(T)) return maskCache.get(T);
  const S = Math.sqrt(1.25);
  const out = [];
  for (let py = 0; py < 2 * T; py++) for (let px = 0; px < 2 * T; px++) {
    const x = px + 0.5, y = py + 0.5;
    if (Math.abs(x - T) / T + Math.abs(y - T / 2) / (T / 2) <= 1) {
      // top: edges TL (x-1), TR (y-1), BR (x+1), BL (y+1)
      const tl = Math.abs(x / 2 + y - T / 2) / S, tr = Math.abs(-x / 2 + y + T / 2) / S;
      const br = Math.abs(x / 2 + y - 1.5 * T) / S, bl = Math.abs(-x / 2 + y - T / 2) / S;
      out.push({ px, py, f: 0, d: [tl, tr, br, bl] });
    } else if (x < T && y > T / 2 + x / 2 && y < 1.5 * T + x / 2) {
      // +y face: left edge ↔ x-1, right ↔ x+1, top ↔ z+1, bottom ↔ z-1
      out.push({ px, py, f: 1, d: [x, T - x, y - (T / 2 + x / 2), 1.5 * T + x / 2 - y] });
    } else if (x >= T && y > 1.5 * T - x / 2 && y < 2.5 * T - x / 2) {
      // +x face: left edge ↔ y+1, right ↔ y-1, top ↔ z+1, bottom ↔ z-1
      out.push({ px, py, f: 2, d: [x - T, 2 * T - x, y - (1.5 * T - x / 2), 2.5 * T - x / 2 - y] });
    }
  }
  maskCache.set(T, out);
  return out;
}

const hash = (x, y, z) => { let h = (x * 374761393 + y * 668265263 + z * 2147483647) | 0; h = (h ^ (h >>> 13)) * 1274126177; return ((h ^ (h >>> 16)) >>> 0) / 4294967295; };

/**
 * Draws the scene. Returns a canvas (low-res when pixel art; scale it with CSS).
 * opts: T tile size, rot 0..3, ambient [r,g,b], shade [top, +y, +x], ao, rim, jitter, pad,
 *       backdrop(ctx, W, H, project) to paint behind, lightsOn
 */
export function render(scene, opts) {
  const { T, rot = 0, ambient = [1, 1, 1], shade = [1, 0.62, 0.8], ao = 0.32, rim = 0.14, jitter = 0.04, pad = 6, lightsOn = true } = opts;
  const N = scene.N;
  const list = [];
  const occ = new Set();
  for (const v of scene.vox.values()) {
    if (v.sides && v.sides.some((s) => sideNear(s, rot, N))) continue;
    if (v.side && sideNear(v.side, rot, N)) continue;
    if (v.lit != null && v.lit !== lightsOn) continue;
    const [x, y] = rotXY(v.x, v.y, rot, N);
    list.push({ ...v, x, y });
    occ.add(K(x, y, v.z));
  }
  const has = (x, y, z) => occ.has(K(x, y, z));
  const lights = lightsOn ? scene.lights.map((l) => rotLight(l, rot, N)) : scene.lights.filter((l) => l.always).map((l) => rotLight(l, rot, N));
  list.sort((a, b) => (a.x + a.y + a.z) - (b.x + b.y + b.z) || a.z - b.z || a.x - b.x);

  let minX = 1e9, minY = 1e9, maxX = -1e9, maxY = -1e9;
  for (const v of list) {
    const sx = (v.x - v.y) * T, sy = (v.x + v.y) * T / 2 - v.z * T;
    minX = Math.min(minX, sx); maxX = Math.max(maxX, sx + 2 * T);
    minY = Math.min(minY, sy); maxY = Math.max(maxY, sy + 2 * T);
  }
  const top = opts.headroom ?? 0;
  const W = Math.ceil(maxX - minX + pad * 2), Hh = Math.ceil(maxY - minY + pad * 2 + top);
  const ox = -minX + pad, oy = -minY + pad + top;
  const project = (x, y, z) => [(x - y) * T + T + ox, (x + y) * T / 2 - (z - 1) * T + oy];

  const vox = document.createElement('canvas'); vox.width = W; vox.height = Hh;
  const vctx = vox.getContext('2d');
  const img = vctx.createImageData(W, Hh);
  const buf = new Uint32Array(img.data.buffer);
  const M = masks(T);
  const edgeAO = T * 0.5, rimW = Math.max(1, T * 0.09);

  const shadeFace = (v, f) => {
    const n = f === 0 ? [0, 0, 1] : f === 1 ? [0, 1, 0] : [1, 0, 0];
    const p = f === 0 ? [v.x + 0.5, v.y + 0.5, v.z + 1] : f === 1 ? [v.x + 0.5, v.y + 1, v.z + 0.5] : [v.x + 1, v.y + 0.5, v.z + 0.5];
    const j = 1 + (hash(v.x, v.y, v.z) - 0.5) * 2 * (v.j ?? jitter);
    if (v.e) { const k = (f === 0 ? 1.08 : f === 1 ? 0.9 : 1) * j; return v.c.map((c) => c * k); }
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

  for (const v of list) {
    const [sx, sy] = [(v.x - v.y) * T + ox, (v.x + v.y) * T / 2 - v.z * T + oy];
    const base = [shadeFace(v, 0), shadeFace(v, 1), shadeFace(v, 2)];
    const { x, y, z } = v;
    // which edges have something next to them (ambient occlusion) or nothing (rim light)
    const occTop = [has(x - 1, y, z + 1), has(x, y - 1, z + 1), has(x + 1, y, z + 1), has(x, y + 1, z + 1)];
    const rimTop = [!has(x - 1, y, z) && !has(x - 1, y, z + 1), !has(x, y - 1, z) && !has(x, y - 1, z + 1)];
    const occY = [has(x - 1, y + 1, z), has(x + 1, y + 1, z), has(x, y + 1, z + 1), has(x, y + 1, z - 1)];
    const occX = [has(x + 1, y + 1, z), has(x + 1, y - 1, z), has(x + 1, y, z + 1), has(x + 1, y, z - 1)];
    const aoOn = !v.e;
    for (const m of M) {
      const X = sx + m.px, Y = sy + m.py;
      if (X < 0 || Y < 0 || X >= W || Y >= Hh) continue;
      let k = 1;
      const d = m.d;
      if (m.f === 0) {
        if (aoOn) for (let e = 0; e < 4; e++) if (occTop[e]) k -= ao * Math.max(0, 1 - d[e] / edgeAO);
        if (rimTop[0] && d[0] < rimW) k += rim; else if (rimTop[1] && d[1] < rimW) k += rim * 0.7;
      } else {
        const o = m.f === 1 ? occY : occX;
        if (aoOn) for (let e = 0; e < 4; e++) if (o[e]) k -= ao * 0.85 * Math.max(0, 1 - d[e] / edgeAO);
        if (d[2] < rimW * 0.8 && !has(x, y, z + 1)) k += rim * 0.5;
      }
      const c = base[m.f];
      const r = Math.max(0, Math.min(255, c[0] * k)), g = Math.max(0, Math.min(255, c[1] * k)), b = Math.max(0, Math.min(255, c[2] * k));
      buf[Y * W + X] = (255 << 24) | (b << 16) | (g << 8) | r;
    }
  }
  vctx.putImageData(img, 0, 0);

  const out = document.createElement('canvas'); out.width = W; out.height = Hh;
  const ctx = out.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  if (opts.backdrop) opts.backdrop(ctx, W, Hh, project);
  ctx.drawImage(vox, 0, 0);
  // glow from lamps, screens and neon
  ctx.globalCompositeOperation = 'lighter';
  for (const l of lights) {
    if (!l.glow) continue;
    const [gx, gy] = project(l.x, l.y, l.z);
    const R = l.glow * T;
    const g = ctx.createRadialGradient(gx, gy, 0, gx, gy, R);
    g.addColorStop(0, `rgba(${l.c.join(',')},0.38)`);
    g.addColorStop(0.4, `rgba(${l.c.join(',')},0.12)`);
    g.addColorStop(1, `rgba(${l.c.join(',')},0)`);
    ctx.fillStyle = g; ctx.fillRect(gx - R, gy - R, R * 2, R * 2);
  }
  ctx.globalCompositeOperation = 'source-over';
  return out;
}
