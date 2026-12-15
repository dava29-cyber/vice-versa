/** The heart: a 16×12 pixel grid split down the middle (cols 0–7 and 8–15), in the app icon's colours.
 *  Drawn in cell units: one cell = 1 user unit. */
export const HEART = [
  '..####....####..',
  '.######..######.',
  '################',
  '################',
  '################',
  '.##############.',
  '..############..',
  '...##########...',
  '....########....',
  '.....######.....',
  '......####......',
  '.......##.......',
];
const LEFT = [0, 1, 2, 3, 4, 5, 6, 7];
const RIGHT = [8, 9, 10, 11, 12, 13, 14, 15];

/** The app icon's palette: deep warm red, lit from the top left, no outline. */
export const HEART_COLORS = {
  base: '#ee2340',
  lit: '#ff3d57',
  shade: '#c8102f',
  deep: '#93092a',
  shine: '#ffc4cf',
  glow: '#ff8fa1',
};

function cells(cols: number[]) {
  const C = HEART_COLORS;
  const on = (x: number, y: number) => y >= 0 && y < HEART.length && cols.includes(x) && HEART[y][x] === '#';
  const full = (x: number, y: number) => y >= 0 && y < HEART.length && HEART[y]?.[x] === '#';
  const fill: { x: number; y: number; c: string }[] = [];
  for (let y = 0; y < HEART.length; y++) {
    for (const x of cols) {
      if (!on(x, y)) continue;
      let c = y <= 2 ? C.lit : C.base;
      if (!full(x + 1, y + 1) || !full(x, y + 1)) c = C.shade; // the heart's lower edge
      if (y >= 9 && (!full(x + 1, y + 1) || !full(x, y + 2))) c = C.deep; // and its tip
      if ((y >= 1 && y <= 2 && [2, 3, 10, 11].includes(x)) || (y === 2 && (x === 1 || x === 9))) c = C.shine;
      if ((y === 1 && (x === 4 || x === 12)) || (y === 3 && (x === 2 || x === 10))) c = C.glow;
      fill.push({ x, y, c });
    }
  }
  return fill;
}

export function PixelHalf({ side, className }: { side: 'left' | 'right'; className?: string }) {
  const fill = cells(side === 'left' ? LEFT : RIGHT);
  return (
    <g className={className}>
      {fill.map((f) => <rect key={`f${f.x},${f.y}`} x={f.x} y={f.y} width={1.04} height={1.04} fill={f.c} />)}
    </g>
  );
}

/** A small whole heart (no outline), for the phone screen. */
export function TinyHeart({ x, y, cell }: { x: number; y: number; cell: number }) {
  const out: JSX.Element[] = [];
  HEART.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === '#') out.push(<rect key={`${r},${c}`} x={x + c * cell} y={y + r * cell} width={cell + 0.05} height={cell + 0.05} fill={r < 3 && (c === 2 || c === 3 || c === 11) ? HEART_COLORS.shine : HEART_COLORS.base} />);
  }));
  return <g>{out}</g>;
}

/** Where the halves sit on the cover, as in the app icon: the left one up and tilted, the right one down,
 *  a short gap between them. Each half turns around its own centre (cells 4,6 and 12,6). */
export const SPLIT = { x: 2.4, y: 3.3, tiltL: 6, tiltR: 2 };
const CENTER_L = [4, 6] as const;
const CENTER_R = [12, 6] as const;

/** A point of a half, in cover coordinates once the half is moved and tilted. */
function placed(p: readonly [number, number], side: 'left' | 'right'): [number, number] {
  const [cx, cy] = side === 'left' ? CENTER_L : CENTER_R;
  const a = ((side === 'left' ? SPLIT.tiltL : SPLIT.tiltR) * Math.PI) / 180;
  const dx = p[0] - cx, dy = p[1] - cy;
  const s = side === 'left' ? -1 : 1;
  return [cx + dx * Math.cos(a) - dy * Math.sin(a) + s * SPLIT.x, cy + dx * Math.sin(a) + dy * Math.cos(a) + s * SPLIT.y];
}
export const halfTransform = (side: 'left' | 'right') => {
  const [cx, cy] = side === 'left' ? CENTER_L : CENTER_R;
  const s = side === 'left' ? -1 : 1;
  return `translate(${s * SPLIT.x} ${s * SPLIT.y}) rotate(${side === 'left' ? SPLIT.tiltL : SPLIT.tiltR} ${cx} ${cy})`;
};

/** The route: from the broken edge of the left half, a short GPS line down to the top of the right one's edge. */
const START = placed([8.9, 5.6], 'left');
const END = placed([7.2, 3.3], 'right');
export const ROUTE: [number, number][] = [START, [START[0] + 1.9, START[1] + 0.3], [END[0] - 1.6, END[1] - 0.6], END];
const bez = (t: number) => {
  const [a, b, c, d] = ROUTE;
  const u = 1 - t;
  return [0, 1].map((i) => u * u * u * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t * t * t * d[i]) as [number, number];
};
/** Five cream dashes, evenly spaced along the curve. */
export const ROUTE_DOTS: { x: number; y: number }[] = (() => {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 400; i++) pts.push(bez(i / 400));
  const len: number[] = [0];
  for (let i = 1; i < pts.length; i++) len.push(len[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  const total = len[len.length - 1];
  return [0, 1, 2, 3, 4].map((k) => {
    const i = len.findIndex((l) => l >= (total * k) / 4);
    return { x: pts[i][0], y: pts[i][1] };
  });
})();

export function HeartRoute({ className, fill = '#ffe7b8' }: { className?: string; fill?: string }) {
  return (
    <g className={className}>
      {ROUTE_DOTS.slice(0, -1).map((d, i) => {
        const n = ROUTE_DOTS[i + 1];
        return <rect key={`t${i}`} className="trail" x={(d.x + n.x) / 2 - 0.3} y={(d.y + n.y) / 2 - 0.3} width={0.6} height={0.6} fill="#b8336f" />;
      })}
      {ROUTE_DOTS.map((d, i) => <rect key={i} x={d.x - 0.48} y={d.y - 0.48} width={0.96} height={0.96} fill={fill} />)}
    </g>
  );
}

/** The cover art, drawn like the app icon: both halves apart (left higher, tilted), the dashed route between them. */
export function CoverHeart({ size = 120, className = '' }: { size?: number; className?: string }) {
  return (
    <svg className={`cover-heart ${className}`} width={size} height={(size * 22) / 26} viewBox="-5 -5 26 22" aria-hidden="true">
      <HeartRoute className="cover-path" />
      <g transform={halfTransform('left')}><PixelHalf side="left" className="cover-half l" /></g>
      <g transform={halfTransform('right')}><PixelHalf side="right" className="cover-half r" /></g>
    </svg>
  );
}
