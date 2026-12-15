/**
 * Draws a Skyline tower: isometric pixel floors of a skyscraper over the night city, a sliding floor,
 * cut-offs falling away, and a camera that follows the top. The loop only runs while something moves.
 */
import { BASE, FLOOR_H, axisFor, dropBlock, sideFor, slidePos, type Drop, type Floor } from './skyline';

/** Logical canvas width in pixels; the canvas is scaled up with crisp pixels. */
const LW = 168;
const K = 0.36; // pixels per world unit

export interface DropEvent { level: number; offset: number; t: number; drop: Drop }

interface Falling { f: Floor; level: number; y: number; vy: number; vx: number; vz: number; a: number }
interface Ring { f: Floor; level: number; t0: number }

function hue(level: number) { return (332 - level * 9 + 3600) % 360; }
const faceColor = (level: number, l: number, s = 72) => `hsl(${hue(level)} ${s}% ${l}%)`;
const rnd = (i: number) => { const x = Math.sin(i * 127.1 + 311.7) * 43758.5453; return x - Math.floor(x); };

export class SkylineView {
  private ctx: CanvasRenderingContext2D;
  private LH = 300;
  private floors: Floor[] = [];
  private sliding: { level: number; t0: number } | null = null;
  private replaying: { level: number; from: number; to: number; offset: number; t0: number; dur: number; done: () => void } | null = null;
  private falling: Falling[] = [];
  private rings: Ring[] = [];
  private flash: { level: number; t0: number } | null = null;
  private cam = 0;
  private zoom = 1;
  private zoomTo = 1;
  private raf = 0;
  private last = 0;
  private city: HTMLCanvasElement;
  private overview = false;

  constructor(private canvas: HTMLCanvasElement, private onDrop: (e: DropEvent) => void) {
    this.ctx = canvas.getContext('2d')!;
    this.city = this.drawCity();
    this.resize();
  }

  resize() {
    const r = this.canvas.getBoundingClientRect();
    const w = Math.max(1, r.width), h = Math.max(1, r.height);
    this.LH = Math.round((h / w) * LW);
    this.canvas.width = LW;
    this.canvas.height = this.LH;
    this.kick();
  }

  /** The tower as it stands; no animation. */
  setTower(floors: Floor[], snapCamera = false) {
    this.floors = floors.map((f) => ({ ...f }));
    if (snapCamera) this.cam = this.camTarget();
    this.kick();
  }

  get level() { return this.floors.length; }

  /** Start sliding the next floor, controlled by this phone. */
  startTurn() {
    if (this.replaying) return; // the partner's drop lands first
    this.overview = false;
    this.zoomTo = 1;
    this.sliding = { level: this.level, t0: performance.now() };
    this.kick();
  }

  stopTurn() { this.sliding = null; this.kick(); }

  /** Zoom out to show the whole tower (game over). */
  showAll(on = true) { this.overview = on; this.kick(); }

  isSliding() { return !!this.sliding; }

  tap() {
    if (!this.sliding) return;
    const { level, t0 } = this.sliding;
    const t = Math.round(((performance.now() - t0) / 1000) * 1000) / 1000;
    const offset = Math.round(sideFor(level) * slidePos(t, level) * 100) / 100;
    this.sliding = null;
    const drop = this.applyDrop(level, offset);
    this.onDrop({ level, offset, t, drop });
  }

  /** Play back the other player's drop: the last moment of its slide, then the landing. */
  replay(level: number, offset: number, t: number, done: () => void) {
    this.sliding = null;
    const dur = Math.min(t, 1.1);
    this.replaying = { level, from: t - dur, to: t, offset, t0: performance.now(), dur: Math.max(dur, 0.15), done };
    this.kick();
  }

  destroy() { cancelAnimationFrame(this.raf); this.raf = 0; }

  // ─── internals ───

  private applyDrop(level: number, offset: number): Drop {
    const top = this.floors[this.floors.length - 1];
    const drop = dropBlock(top, axisFor(level), offset);
    if (drop.placed) {
      this.floors.push(drop.placed);
      this.flash = { level, t0: performance.now() };
      if (drop.perfect) this.rings.push({ f: drop.placed, level, t0: performance.now() });
    }
    if (drop.cut) {
      const ax = axisFor(level);
      const away = offset > 0 ? 1 : -1;
      this.falling.push({ f: drop.cut, level, y: level * FLOOR_H, vy: 0, vx: ax === 'x' ? away * 30 : 0, vz: ax === 'z' ? away * 30 : 0, a: 1 });
    }
    this.kick();
    return drop;
  }

  private camTarget() {
    const top = Math.max(0, this.level - 1) * FLOOR_H;
    return this.overview ? top / 2 : top;
  }

  private kick() {
    if (this.raf) return;
    this.last = performance.now();
    this.raf = requestAnimationFrame(this.frame);
  }

  private frame = (now: number) => {
    this.raf = 0;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    let busy = !!this.sliding || !!this.replaying;

    if (this.replaying) {
      const r = this.replaying;
      if ((now - r.t0) / 1000 >= r.dur) {
        this.replaying = null;
        this.applyDrop(r.level, r.offset);
        r.done();
        busy = true;
      }
    }
    for (const p of this.falling) {
      p.vy -= 900 * dt; p.y += p.vy * dt;
      const ax = p.vx * dt, az = p.vz * dt;
      p.f = { ...p.f, x: p.f.x + ax, z: p.f.z + az };
      if (p.y < this.cam - 500) p.a -= dt * 3;
    }
    this.falling = this.falling.filter((p) => p.a > 0 && p.y > -1600);
    this.rings = this.rings.filter((r) => now - r.t0 < 600);
    if (this.flash && now - this.flash.t0 > 260) this.flash = null;
    const target = this.camTarget();
    this.cam += (target - this.cam) * (1 - Math.exp(-dt * 5));
    const fit = this.overview ? Math.min(1, (this.LH * 0.46) / Math.max(1, this.level * FLOOR_H * K + 40)) : 1;
    this.zoomTo = fit;
    this.zoom += (this.zoomTo - this.zoom) * (1 - Math.exp(-dt * 3));
    busy ||= this.falling.length > 0 || this.rings.length > 0 || !!this.flash || Math.abs(target - this.cam) > 0.3 || Math.abs(this.zoomTo - this.zoom) > 0.002;

    this.draw(now);
    if (busy) this.raf = requestAnimationFrame(this.frame);
  };

  private proj(x: number, y: number, z: number): [number, number] {
    const k = K * this.zoom;
    const horizon = this.LH * (this.overview ? 0.4 : 0.6);
    return [LW / 2 + (x - z) * k, horizon + (x + z - BASE) * k / 2 - (y - this.cam) * k];
  }

  private draw(now: number) {
    const c = this.ctx;
    c.imageSmoothingEnabled = false;
    // sky
    const g = c.createLinearGradient(0, 0, 0, this.LH);
    g.addColorStop(0, '#07051a'); g.addColorStop(0.55, '#1c0f3d'); g.addColorStop(1, '#4a1b55');
    c.fillStyle = g; c.fillRect(0, 0, LW, this.LH);
    for (let i = 0; i < 60; i++) {
      const sy = (rnd(i * 2) * this.LH * 1.6 + this.cam * K * 0.08) % (this.LH * 1.6) - this.LH * 0.3;
      c.fillStyle = `rgba(255,244,214,${0.25 + rnd(i * 3) * 0.6})`;
      c.fillRect(Math.floor(rnd(i) * LW), Math.floor(sy), 1, 1);
    }
    // the city falls away as the tower climbs
    const cityY = this.LH - this.city.height + 18 + this.cam * K * 0.35 * this.zoom;
    if (cityY < this.LH) c.drawImage(this.city, 0, Math.round(cityY));

    // falling pieces behind the tower go first
    const top = this.floors[this.floors.length - 1];
    const depth = (f: Floor) => f.x + f.w / 2 + f.z + f.d / 2;
    const behind = (p: Falling) => !!top && depth(p.f) < depth(top);
    const drawFalling = (back: boolean) => {
      for (const p of this.falling) {
        if (behind(p) !== back) continue;
        c.globalAlpha = Math.max(0, p.a);
        this.prism(p.f, p.y, FLOOR_H, p.level, false);
        c.globalAlpha = 1;
      }
    };
    drawFalling(true);
    // the tower; the foundation reaches down into the street
    const base = this.floors[0];
    if (base) this.prism(base, -40 * FLOOR_H, FLOOR_H, 0, true);
    for (let i = 1; i < this.floors.length; i++) {
      const lit = this.flash && this.flash.level === i ? 1 - (now - this.flash.t0) / 260 : 0;
      this.prism(this.floors[i], i * FLOOR_H, FLOOR_H, i, false, lit);
    }
    // the sliding floor
    const slideFloor = (level: number, offset: number) => {
      const top = this.floors[this.floors.length - 1];
      if (!top) return;
      const f = axisFor(level) === 'x' ? { ...top, x: top.x + offset } : { ...top, z: top.z + offset };
      this.prism(f, level * FLOOR_H, FLOOR_H, level, false, 0.12);
    };
    if (this.sliding) {
      const { level, t0 } = this.sliding;
      slideFloor(level, sideFor(level) * slidePos((now - t0) / 1000, level));
    }
    if (this.replaying) {
      const r = this.replaying;
      const u = Math.min(1, (now - r.t0) / 1000 / r.dur);
      const t = r.from + (r.to - r.from) * u;
      slideFloor(r.level, u >= 1 ? r.offset : sideFor(r.level) * slidePos(t, r.level));
    }
    drawFalling(false);
    // perfect rings
    for (const r of this.rings) {
      const u = (now - r.t0) / 600;
      const grow = 2 + u * 14;
      const y = (r.level + 1) * FLOOR_H;
      const pts = [
        this.proj(r.f.x - grow, y, r.f.z - grow), this.proj(r.f.x + r.f.w + grow, y, r.f.z - grow),
        this.proj(r.f.x + r.f.w + grow, y, r.f.z + r.f.d + grow), this.proj(r.f.x - grow, y, r.f.z + r.f.d + grow),
      ];
      c.strokeStyle = `rgba(255,255,255,${0.9 * (1 - u)})`;
      c.lineWidth = 1;
      c.beginPath();
      pts.forEach(([x, yy], i) => (i ? c.lineTo(Math.round(x) + 0.5, Math.round(yy) + 0.5) : c.moveTo(Math.round(x) + 0.5, Math.round(yy) + 0.5)));
      c.closePath(); c.stroke();
    }
  }

  /** One floor: top and the two faces you can see, with lit windows. */
  private prism(f: Floor, y0: number, h: number, level: number, foundation: boolean, glow = 0) {
    const c = this.ctx;
    const y1 = y0 + (foundation ? -y0 + h : h);
    const A = this.proj(f.x, y1, f.z), B = this.proj(f.x + f.w, y1, f.z), C = this.proj(f.x + f.w, y1, f.z + f.d), D = this.proj(f.x, y1, f.z + f.d);
    const B0 = this.proj(f.x + f.w, y0, f.z), C0 = this.proj(f.x + f.w, y0, f.z + f.d), D0 = this.proj(f.x, y0, f.z + f.d);
    const poly = (pts: [number, number][], fill: string) => {
      c.fillStyle = fill; c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(Math.round(x), Math.round(y)) : c.moveTo(Math.round(x), Math.round(y))));
      c.closePath(); c.fill();
    };
    const lv = foundation ? 0 : level;
    const L = (l: number) => (foundation ? `hsl(262 32% ${l * 0.45}%)` : faceColor(lv, Math.min(92, l + glow * 25)));
    poly([D, C, C0, D0], L(34));
    poly([B, C, C0, B0], L(48));
    poly([A, B, C, D], L(66));
    // a lighter edge on the roof
    c.fillStyle = foundation ? 'rgba(255,255,255,0.08)' : `hsl(${hue(lv)} 90% ${Math.min(94, 80 + glow * 14)}%)`;
    const edge = (p: [number, number], q: [number, number]) => {
      const n = Math.max(Math.abs(q[0] - p[0]), Math.abs(q[1] - p[1]));
      for (let i = 0; i <= n; i++) c.fillRect(Math.round(p[0] + ((q[0] - p[0]) * i) / n), Math.round(p[1] + ((q[1] - p[1]) * i) / n), 1, 1);
    };
    edge(D, C); edge(C, B);
    // windows: a row on each face, every few units
    const rows = foundation ? 0 : 1;
    for (let r = 0; r < rows; r++) {
      const wy = y0 + h * 0.5;
      for (let u = 6; u < f.d - 3; u += 9) {
        const [x, y] = this.proj(f.x + f.w, wy, f.z + u);
        const on = rnd(level * 31 + u) > 0.35;
        c.fillStyle = on ? (rnd(level + u) > 0.85 ? '#ff7ac0' : '#ffe08a') : 'rgba(10,6,30,0.45)';
        c.fillRect(Math.round(x), Math.round(y) - 1, 1, 2);
      }
      for (let u = 6; u < f.w - 3; u += 9) {
        const [x, y] = this.proj(f.x + u, wy, f.z + f.d);
        const on = rnd(level * 17 + u * 3) > 0.35;
        c.fillStyle = on ? (rnd(level * 3 + u) > 0.85 ? '#7af0ff' : '#ffd36b') : 'rgba(10,6,30,0.5)';
        c.fillRect(Math.round(x), Math.round(y) - 1, 1, 2);
      }
    }
  }

  /** The skyline below: two rows of buildings with lit windows, drawn once. */
  private drawCity(): HTMLCanvasElement {
    const W = LW, H = 120;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const c = cv.getContext('2d')!;
    const layer = (seed: number, minTop: number, spread: number, cols: [string, string], light: number) => {
      let x = -2, i = 0;
      while (x < W) {
        const w = 7 + Math.floor(rnd(seed + i * 3) * 13), top = Math.floor(minTop + rnd(seed + i * 5) * spread);
        c.fillStyle = cols[i % 2]; c.fillRect(x, top, w, H - top);
        if (rnd(seed + i) > 0.8) { c.fillRect(x + Math.floor(w / 2), top - 5, 1, 5); }
        for (let wy = top + 3; wy < H; wy += 4) for (let wx = x + 2; wx < x + w - 1; wx += 3)
          if (rnd(wx * 13 + wy * 7 + seed) > light) { c.fillStyle = rnd(wx + wy + seed) > 0.88 ? '#ff5fa2' : '#ffd76a'; c.fillRect(wx, wy, 1, 1); }
        x += w + 1; i++;
      }
    };
    layer(11, 18, 40, ['#1a1238', '#160f31'], 0.78);
    layer(97, 52, 40, ['#110b26', '#0e0920'], 0.7);
    return cv;
  }
}
