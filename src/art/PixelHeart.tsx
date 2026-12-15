/** The cover-art heart: a 16×12 pixel grid split down the middle (cols 0–7 and 8–15).
 *  Same grid and shading as scripts/make-icons.mjs. Drawn in cell units: one cell = 1 user unit. */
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
const INK = '#1a0b2e';
const LEFT = [0, 1, 2, 3, 4, 5, 6, 7];
const RIGHT = [8, 9, 10, 11, 12, 13, 14, 15];

function cells(cols: number[]) {
  const on = (x: number, y: number) => y >= 0 && y < HEART.length && cols.includes(x) && HEART[y][x] === '#';
  const outline: { x: number; y: number; seam: boolean }[] = [];
  const fill: { x: number; y: number; c: string }[] = [];
  const full = (x: number, y: number) => y >= 0 && y < HEART.length && HEART[y]?.[x] === '#';
  const left = cols[0] === 0;
  for (let y = -1; y <= HEART.length; y++) {
    for (let x = cols[0] - 1; x <= cols[cols.length - 1] + 1; x++) {
      if (on(x, y)) continue;
      let near = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (on(x + dx, y + dy)) near = true;
      // the cut-edge outline: covered by the other half once they join
      if (near) outline.push({ x, y, seam: left ? x >= 8 : x <= 7 });
    }
  }
  for (let y = 0; y < HEART.length; y++) {
    for (const x of cols) {
      if (!on(x, y)) continue;
      let c = '#ff3d7f';
      if (!full(x + 1, y + 1) || !full(x, y + 1)) c = '#c41e5c'; // shade the whole heart's edge, not the cut
      if ((y >= 1 && y <= 2 && [2, 3, 10, 11].includes(x)) || (y === 2 && x === 1)) c = '#ffb3cf';
      if (y === 1 && (x === 4 || x === 12)) c = '#ff7aa8';
      fill.push({ x, y, c });
    }
  }
  return { outline, fill };
}

export function PixelHalf({ side, className }: { side: 'left' | 'right'; className?: string }) {
  const { outline, fill } = cells(side === 'left' ? LEFT : RIGHT);
  return (
    <g className={className}>
      {outline.map((o) => <rect key={`o${o.x},${o.y}`} className={o.seam ? 'seam' : undefined} x={o.x} y={o.y} width={1.02} height={1.02} fill={INK} />)}
      {fill.map((f) => <rect key={`f${f.x},${f.y}`} x={f.x} y={f.y} width={1.02} height={1.02} fill={f.c} />)}
    </g>
  );
}

/** A small whole heart (no outline), for the phone screen. */
export function TinyHeart({ x, y, cell }: { x: number; y: number; cell: number }) {
  const out: JSX.Element[] = [];
  HEART.forEach((row, r) => [...row].forEach((ch, c) => {
    if (ch === '#') out.push(<rect key={`${r},${c}`} x={x + c * cell} y={y + r * cell} width={cell + 0.05} height={cell + 0.05} fill={r < 3 && (c === 2 || c === 3 || c === 11) ? '#ffb3cf' : '#ff3d7f'} />);
  }));
  return <g>{out}</g>;
}

/** The cover art: both halves apart (left a little higher), the dashed road between them. Same proportions as the
 *  app icon and the intro's first union frame. */
export function CoverHeart({ size = 120, className = '' }: { size?: number; className?: string }) {
  return (
    <svg className={`cover-heart ${className}`} width={size} height={(size * 20) / 22} viewBox="-3 -4 22 20" shapeRendering="crispEdges" aria-hidden="true">
      <g className="cover-path">{[-2.5, -0.5, 1.5, 3.5, 5.5, 7.5, 9.5, 11.5, 13.5].map((y) => <rect key={y} x={7.6} y={y} width={0.8} height={0.8} fill="#fff3c4" />)}</g>
      <g transform="translate(-1.8 -1.3)"><PixelHalf side="left" className="cover-half l" /></g>
      <g transform="translate(1.8 1.3)"><PixelHalf side="right" className="cover-half r" /></g>
    </svg>
  );
}
