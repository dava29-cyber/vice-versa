import type { ReactNode } from 'react';
import type { Slot } from '../game/room';

/**
 * The safehouse, drawn in pixels: one room seen from the front, 440×180 units (one unit = one pixel of the art).
 * Everything is plain rects on whole units so it stays crisp at any zoom. Furniture sits on the floor line (y 138).
 */
export const ROOM_W = 440;
export const ROOM_H = 180;

export type TimeOfDay = 'dawn' | 'day' | 'sunset' | 'night';

export function timeOfDay(now = new Date()): TimeOfDay {
  const h = Number(now.toLocaleString('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }));
  if (h >= 5 && h < 7) return 'dawn';
  if (h >= 7 && h < 17) return 'day';
  if (h >= 17 && h < 20) return 'sunset';
  return 'night';
}

/** A rect on whole pixels. */
const R = ({ x, y, w, h, c, o, className }: { x: number; y: number; w: number; h: number; c: string; o?: number; className?: string }) =>
  <rect x={x} y={y} width={w} height={h} fill={c} opacity={o} className={className} />;

/** Where each slot's thing stands, for tap targets, decorate markers and shop thumbnails. */
export const SLOT_BOX: Record<Slot, [number, number, number, number]> = {
  bed: [6, 40, 90, 100],
  wall: [18, 22, 48, 52],
  curtains: [90, 12, 84, 92],
  safe: [112, 104, 36, 36],
  plant: [174, 86, 22, 54],
  sofa: [198, 92, 78, 48],
  light: [204, 0, 92, 140],
  rug: [190, 140, 94, 24],
  tv: [296, 74, 60, 66],
  music: [362, 92, 38, 48],
  arcade: [404, 62, 32, 78],
};

// ─── the room itself ───

const SKY: Record<TimeOfDay, [string, string, string]> = {
  dawn: ['#3b2b6e', '#c46a9a', '#ffb08a'],
  day: ['#5fb4ea', '#8fd0f4', '#cdeefc'],
  sunset: ['#2a1a5c', '#b8387a', '#ff7a3a'],
  night: ['#0b0826', '#1d1248', '#3a1f5e'],
};

function Skyline({ tod }: { tod: TimeOfDay }) {
  // a few buildings, a spire in the middle (like the icon), lit windows after dark
  const towers: [number, number, number][] = [[100, 70, 10], [109, 62, 8], [116, 74, 9], [124, 52, 9], [132, 44, 6], [137, 60, 10], [146, 68, 8], [153, 58, 11]];
  const lit = tod === 'night' || tod === 'sunset' || tod === 'dawn';
  const body = tod === 'day' ? '#6a7fa8' : '#1a1034';
  return (
    <g>
      {towers.map(([x, y, w], i) => <R key={i} x={x} y={y} w={w} h={96 - y} c={body} />)}
      <R x={134} y={36} w={2} h={8} c={body} />
      {lit && towers.flatMap(([x, y, w], i) =>
        Array.from({ length: Math.floor((92 - y) / 5) }, (_, r) => Array.from({ length: Math.floor(w / 3) }, (_, k) =>
          ((i * 7 + r * 3 + k * 5) % 4 === 0) ? <R key={`${i}-${r}-${k}`} x={x + 1 + k * 3} y={y + 3 + r * 5} w={1} h={2} c="#ffd27a" className={(i + r + k) % 5 === 0 ? 'room-tw' : undefined} /> : null)))}
    </g>
  );
}

export function RoomShell({ tod }: { tod: TimeOfDay }) {
  const [top, mid, low] = SKY[tod];
  return (
    <g>
      <defs>
        <linearGradient id="room-sky" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor={top} /><stop offset="0.6" stopColor={mid} /><stop offset="1" stopColor={low} />
        </linearGradient>
        <linearGradient id="room-floor" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#4a2f2a" /><stop offset="1" stopColor="#5e3c32" />
        </linearGradient>
      </defs>
      {/* wall with soft stripes */}
      <R x={0} y={0} w={ROOM_W} h={122} c="#3b2a5c" />
      {Array.from({ length: ROOM_W / 8 }, (_, i) => <R key={i} x={i * 8} y={10} w={4} h={108} c="#382755" />)}
      <R x={0} y={0} w={ROOM_W} h={8} c="#22163a" />
      <R x={0} y={8} w={ROOM_W} h={2} c="#4d3874" />
      {/* floor: planks */}
      <R x={0} y={122} w={ROOM_W} h={58} c="url(#room-floor)" />
      {[128, 136, 146, 158, 172].map((y, i) => <R key={y} x={0} y={y} w={ROOM_W} h={1} c="#3e2723" o={0.7 - i * 0.08} />)}
      {Array.from({ length: 22 }, (_, i) => {
        const row = i % 5, x = ((i * 53) % ROOM_W);
        const ys = [122, 128, 136, 146, 158];
        const hs = [6, 8, 10, 12, 14];
        return <R key={`j${i}`} x={x} y={ys[row]} w={1} h={hs[row]} c="#3e2723" o={0.6} />;
      })}
      {/* baseboard */}
      <R x={0} y={116} w={ROOM_W} h={6} c="#2a1a40" />
      <R x={0} y={116} w={ROOM_W} h={1} c="#5a4380" />
      {/* the window: the city, always */}
      <R x={98} y={16} w={68} h={84} c="#e8d7c0" />
      <R x={98} y={98} w={68} h={2} c="#b8a48d" />
      <R x={100} y={18} w={64} h={78} c="url(#room-sky)" />
      {tod === 'night' && [[106, 24], [120, 30], [150, 22], [158, 34], [112, 40], [142, 28]].map(([x, y], i) =>
        <R key={i} x={x} y={y} w={1} h={1} c="#fff7d6" className={i % 2 ? 'room-tw' : undefined} />)}
      {tod === 'day' && <><R x={142} y={26} w={10} h={3} c="#ffffff" o={0.8} /><R x={145} y={24} w={6} h={2} c="#ffffff" o={0.8} /></>}
      {(tod === 'sunset' || tod === 'dawn') && <R x={100} y={84} w={64} h={12} c="#ffb36b" o={0.35} />}
      <Skyline tod={tod} />
      <R x={131} y={18} w={2} h={78} c="#e8d7c0" />
      <R x={100} y={56} w={64} h={2} c="#e8d7c0" />
      <R x={94} y={100} w={76} h={4} c="#d9c6ad" />
      <R x={94} y={104} w={76} h={1} c="#8f7b66" />
      {/* light from the window on the floor */}
      {tod !== 'night' && <polygon points="100,124 164,124 190,176 112,176" fill={tod === 'day' ? '#fff6d8' : '#ffb07a'} opacity={tod === 'day' ? 0.12 : 0.16} />}
    </g>
  );
}

/** Day lets the room breathe; after dark it dims unless a light is on. */
export function RoomShade({ tod, lit }: { tod: TimeOfDay; lit: boolean }) {
  const o = tod === 'day' ? 0 : tod === 'night' ? (lit ? 0.32 : 0.55) : lit ? 0.12 : 0.22;
  return o ? <rect x={0} y={0} width={ROOM_W} height={ROOM_H} fill="#0a0620" opacity={o} pointerEvents="none" /> : null;
}

// ─── fixed pieces: they show what the two of you have done ───

export function TrophyShelf({ count }: { count: number }) {
  const n = Math.min(count, 9);
  return (
    <g>
      <R x={298} y={46} w={56} h={3} c="#7a4a35" />
      <R x={298} y={49} w={56} h={1} c="#4a2a20" />
      <R x={302} y={50} w={2} h={4} c="#4a2a20" /><R x={348} y={50} w={2} h={4} c="#4a2a20" />
      {Array.from({ length: n }, (_, i) => {
        const x = 301 + i * 6;
        const gold = i % 3 === 2 ? '#c9d3e6' : '#f2c14e';
        return (
          <g key={i}>
            <R x={x} y={38} w={5} h={3} c={gold} />
            <R x={x + 1} y={41} w={3} h={1} c={gold} />
            <R x={x + 2} y={42} w={1} h={2} c={gold} />
            <R x={x + 1} y={44} w={3} h={2} c="#8a5a2b" />
            <R x={x} y={38} w={1} h={1} c="#fff3c4" />
          </g>
        );
      })}
      {n === 0 && <R x={318} y={42} w={16} h={4} c="#2f2148" />}
    </g>
  );
}

export function PhotoFrame({ url }: { url: string | null }) {
  return (
    <g>
      <R x={68} y={34} w={24} h={22} c="#c9a46a" />
      <R x={68} y={55} w={24} h={1} c="#8a6a3a" />
      <R x={70} y={36} w={20} h={18} c="#2a1c45" />
      {url
        ? <image href={url} x={70} y={36} width={20} height={18} preserveAspectRatio="xMidYMid slice" />
        : <g><R x={76} y={42} w={3} h={3} c="#ee2340" /><R x={81} y={42} w={3} h={3} c="#ee2340" /><R x={76} y={45} w={8} h={2} c="#ee2340" /><R x={78} y={47} w={4} h={2} c="#ee2340" /></g>}
    </g>
  );
}

export function Calendar() {
  return (
    <g>
      <R x={364} y={42} w={18} h={22} c="#f3ece0" />
      <R x={364} y={42} w={18} h={5} c="#d8344f" />
      <R x={367} y={40} w={1} h={4} c="#2a1c45" /><R x={378} y={40} w={1} h={4} c="#2a1c45" />
      {Array.from({ length: 12 }, (_, i) => <R key={i} x={366 + (i % 4) * 4} y={49 + Math.floor(i / 4) * 4} w={2} h={2} c={i === 9 ? '#d8344f' : '#9a8fb0'} />)}
    </g>
  );
}

// ─── the things you buy ───

const NEON_FONT: Record<string, string[]> = {
  V: ['1.1', '1.1', '1.1', '1.1', '.1.'], I: ['111', '.1.', '.1.', '.1.', '111'], C: ['111', '1..', '1..', '1..', '111'],
  E: ['111', '1..', '11.', '1..', '111'], R: ['11.', '1.1', '11.', '1.1', '1.1'], S: ['111', '1..', '111', '..1', '111'],
  A: ['.1.', '1.1', '111', '1.1', '1.1'],
};
function NeonText({ text, x, y, c }: { text: string; x: number; y: number; c: string }) {
  const out: ReactNode[] = [];
  let cx = x;
  for (const ch of text) {
    if (ch === ' ') { cx += 3; continue; }
    NEON_FONT[ch]?.forEach((row, r) => [...row].forEach((v, k) => { if (v === '1') out.push(<R key={`${cx}-${r}-${k}`} x={cx + k} y={y + r} w={1} h={1} c={c} />); }));
    cx += 4;
  }
  return <g>{out}</g>;
}

const sprites: Record<string, (p: { on: boolean }) => ReactNode> = {
  mattress: () => (
    <g>
      <R x={12} y={130} w={76} h={8} c="#2a1c45" o={0.5} />
      <R x={12} y={122} w={74} h={12} c="#e6def2" />
      <R x={12} y={132} w={74} h={2} c="#b9add3" />
      <R x={14} y={116} w={18} h={7} c="#ffffff" /><R x={14} y={122} w={18} h={1} c="#cfc6e4" />
      <R x={42} y={118} w={44} h={14} c="#5b4fb8" />
      <R x={42} y={118} w={44} h={2} c="#7a6fd6" />
      {[50, 60, 70, 80].map((x) => <R key={x} x={x} y={122} w={1} h={10} c="#4a3f9a" />)}
    </g>
  ),
  bed_queen: () => (
    <g>
      <R x={8} y={84} w={8} h={54} c="#7a4a35" /><R x={8} y={84} w={8} h={2} c="#9a6249" />
      <R x={10} y={90} w={4} h={20} c="#6a3e2c" />
      <R x={86} y={108} w={6} h={30} c="#7a4a35" /><R x={86} y={108} w={6} h={2} c="#9a6249" />
      <R x={16} y={126} w={70} h={8} c="#6a3e2c" />
      <R x={16} y={112} w={70} h={14} c="#f1ebfa" />
      <R x={18} y={104} w={20} h={9} c="#ffffff" /><R x={18} y={112} w={20} h={1} c="#cfc6e4" />
      <R x={40} y={108} w={46} h={18} c="#b02a4a" /><R x={40} y={108} w={46} h={2} c="#d04466" />
      {[48, 58, 68, 78].map((x) => <R key={x} x={x} y={112} w={2} h={14} c="#8e1f3b" />)}
      <R x={16} y={134} w={3} h={4} c="#4a2a20" /><R x={83} y={134} w={3} h={4} c="#4a2a20" />
    </g>
  ),
  bed_canopy: ({ on }) => (
    <g>
      {sprites.bed_queen({ on })}
      {/* a low canopy, under the map and the photo */}
      <R x={8} y={76} w={3} h={62} c="#5a3526" /><R x={89} y={76} w={3} h={62} c="#5a3526" />
      <R x={6} y={74} w={88} h={5} c="#9c1b3a" /><R x={6} y={79} w={88} h={2} c="#6e1229" />
      {[10, 30, 50, 70].map((x) => <R key={x} x={x} y={81} w={14} h={3} c="#9c1b3a" o={0.9} />)}
      <R x={11} y={81} w={6} h={34} c="#c44569" o={0.55} /><R x={83} y={81} w={6} h={34} c="#c44569" o={0.55} />
      {Array.from({ length: 11 }, (_, i) => <R key={i} x={12 + i * 7} y={83 + (i % 2) * 2} w={2} h={2} c="#ffe28a" className={i % 3 === 0 ? 'room-tw' : undefined} />)}
    </g>
  ),
  couch_thrift: () => (
    <g>
      <R x={202} y={134} w={70} h={4} c="#1a1030" o={0.4} />
      <R x={206} y={100} w={62} h={22} c="#c48a2a" /><R x={206} y={100} w={62} h={2} c="#e0a843" />
      <R x={200} y={110} w={10} h={24} c="#d9a13b" /><R x={264} y={110} w={10} h={24} c="#d9a13b" />
      <R x={200} y={110} w={10} h={2} c="#efbf5e" /><R x={264} y={110} w={10} h={2} c="#efbf5e" />
      <R x={210} y={118} w={26} h={12} c="#e0ab47" /><R x={238} y={118} w={26} h={12} c="#e0ab47" />
      <R x={210} y={118} w={26} h={2} c="#f3c768" /><R x={238} y={118} w={26} h={2} c="#f3c768" />
      <R x={200} y={130} w={74} h={4} c="#a06f1d" />
      <R x={204} y={134} w={3} h={4} c="#3e2723" /><R x={267} y={134} w={3} h={4} c="#3e2723" />
      <R x={248} y={104} w={9} h={8} c="#5ec8ff" /><R x={248} y={104} w={9} h={1} c="#9ae0ff" />
    </g>
  ),
  sofa_velvet: () => (
    <g>
      <R x={200} y={134} w={74} h={4} c="#1a1030" o={0.4} />
      <R x={204} y={96} w={66} h={26} c="#8a1633" /><R x={204} y={96} w={66} h={2} c="#b42446" />
      {[214, 226, 238, 250, 262].map((x) => <R key={x} x={x} y={104} w={1} h={1} c="#5e0e22" />)}
      {[220, 232, 244, 256].map((x) => <R key={x} x={x} y={112} w={1} h={1} c="#5e0e22" />)}
      <R x={198} y={106} w={12} h={28} c="#9c1b3a" /><R x={264} y={106} w={12} h={28} c="#9c1b3a" />
      <R x={198} y={106} w={12} h={3} c="#c22a50" /><R x={264} y={106} w={12} h={3} c="#c22a50" />
      <R x={210} y={118} w={54} h={12} c="#a81e40" /><R x={210} y={118} w={54} h={2} c="#cf3358" />
      <R x={236} y={118} w={1} h={12} c="#7a1430" />
      <R x={198} y={130} w={78} h={4} c="#6e1229" />
      <R x={202} y={134} w={2} h={4} c="#d4a73a" /><R x={270} y={134} w={2} h={4} c="#d4a73a" />
      <R x={214} y={108} w={10} h={9} c="#f2c14e" o={0.9} />
    </g>
  ),
  tv_box: () => (
    <g>
      <R x={306} y={136} w={34} h={2} c="#1a1030" o={0.4} />
      <R x={308} y={114} w={30} h={22} c="#c49a6c" /><R x={308} y={114} w={30} h={3} c="#d9b384" />
      <R x={321} y={114} w={4} h={22} c="#e8d7a8" o={0.7} />
      <R x={312} y={124} w={8} h={6} c="#a87e52" />
      <R x={316} y={108} w={12} h={6} c="#1a1030" /><R x={317} y={109} w={10} h={4} c="#2d6aa0" />
    </g>
  ),
  tv_crt: ({ on }) => (
    <g>
      <R x={300} y={136} w={50} h={2} c="#1a1030" o={0.4} />
      <R x={300} y={120} w={50} h={16} c="#7a4a35" /><R x={300} y={120} w={50} h={2} c="#9a6249" />
      <R x={324} y={124} w={1} h={10} c="#4a2a20" />
      <R x={306} y={92} w={36} h={28} c="#8d8aa0" /><R x={306} y={92} w={36} h={2} c="#b3b0c6" />
      <R x={309} y={95} w={24} h={21} c={on ? '#7fe3ff' : '#22303f'} className={on ? 'room-flicker' : undefined} />
      {on && [98, 103, 108, 113].map((y) => <R key={y} x={309} y={y} w={24} h={1} c="#3aa6d0" o={0.6} />)}
      <R x={336} y={98} w={3} h={3} c="#3a3550" /><R x={336} y={104} w={3} h={3} c="#3a3550" />
      <R x={318} y={84} w={1} h={8} c="#3a3550" /><R x={326} y={86} w={1} h={6} c="#3a3550" />
    </g>
  ),
  tv_big: ({ on }) => (
    <g>
      <R x={296} y={136} w={60} h={2} c="#1a1030" o={0.4} />
      <R x={296} y={122} w={60} h={14} c="#241838" /><R x={296} y={122} w={60} h={2} c="#3c2b5c" />
      <R x={300} y={126} w={14} h={6} c="#1a1030" /><R x={338} y={126} w={14} h={6} c="#1a1030" />
      <R x={322} y={116} w={8} h={6} c="#1a1030" />
      <R x={298} y={78} w={56} h={38} c="#0f0a1c" />
      {on ? (
        <g className="room-flicker">
          <R x={300} y={80} w={52} h={34} c="#2a1a5c" />
          <R x={300} y={96} w={52} h={10} c="#c2407a" /><R x={300} y={104} w={52} h={10} c="#ff8a3d" />
          <R x={318} y={92} w={12} h={6} c="#ffd27a" />
          {[[302, 98, 6], [310, 94, 5], [332, 90, 4], [340, 96, 8]].map(([x, y, w], i) => <R key={i} x={x} y={y} w={w} h={114 - y} c="#1a1034" />)}
        </g>
      ) : <R x={300} y={80} w={52} h={34} c="#1c1730" />}
      <R x={300} y={80} w={14} h={1} c="#ffffff" o={0.15} />
    </g>
  ),
  rug_neon: () => (
    <g>
      <R x={190} y={142} w={94} h={20} c="#ff5fa2" />
      <R x={193} y={145} w={88} h={14} c="#2b1a4a" />
      {Array.from({ length: 11 }, (_, i) => <R key={i} x={196 + i * 8} y={148 + (i % 2) * 4} w={6} h={2} c="#5ee6ff" />)}
    </g>
  ),
  rug_persian: () => (
    <g>
      <R x={188} y={142} w={98} h={22} c="#7a1230" />
      <R x={190} y={144} w={94} h={18} c="#9c2340" />
      <R x={194} y={147} w={86} h={12} c="#7a1230" />
      {Array.from({ length: 9 }, (_, i) => <R key={i} x={198 + i * 9} y={150} w={4} h={6} c="#d4a73a" />)}
      <R x={232} y={149} w={10} h={8} c="#f2c14e" />
      {Array.from({ length: 16 }, (_, i) => <R key={`f${i}`} x={186 + i * 6.5} y={164} w={1} h={2} c="#e8d7c0" />)}
    </g>
  ),
  bulb: ({ on }) => (
    <g>
      <R x={238} y={0} w={1} h={30} c="#1a1030" />
      <R x={236} y={30} w={5} h={3} c="#55507a" />
      <R x={235} y={33} w={7} h={6} c={on ? '#fff4c2' : '#8b8576'} />
      {on && <circle cx={238.5} cy={36} r={18} fill="url(#room-glow)" />}
    </g>
  ),
  lamp_lava: ({ on }) => (
    <g>
      <R x={276} y={136} w={20} h={2} c="#1a1030" o={0.4} />
      <R x={278} y={114} w={16} h={3} c="#7a4a35" /><R x={280} y={117} w={2} h={19} c="#5a3526" /><R x={290} y={117} w={2} h={19} c="#5a3526" />
      <R x={282} y={108} w={8} h={6} c="#3a3550" />
      <R x={283} y={88} w={6} h={20} c={on ? '#ffb36b' : '#6b5a6a'} />
      {on && <g className="room-lava"><R x={284} y={92} w={3} h={4} c="#ff4d8a" /><R x={285} y={100} w={3} h={3} c="#ff4d8a" /></g>}
      <R x={282} y={84} w={8} h={4} c="#3a3550" />
      {on && <circle cx={286} cy={98} r={22} fill="url(#room-glow)" />}
    </g>
  ),
  neon_vv: ({ on }) => {
    const pink = on ? '#ff5fa2' : '#6a3a5a';
    const cyan = on ? '#5ee6ff' : '#3a5a6a';
    return (
      <g filter={on ? 'url(#room-neon)' : undefined}>
        <R x={210} y={34} w={58} h={1} c={cyan} /><R x={210} y={52} w={58} h={1} c={cyan} />
        <R x={210} y={34} w={1} h={19} c={cyan} /><R x={267} y={34} w={1} h={19} c={cyan} />
        <NeonText text="VICE" x={222} y={37} c="#fff3f8" />
        <NeonText text="VERSA" x={220} y={45} c={pink} />
        <R x={214} y={41} w={2} h={2} c={pink} /><R x={262} y={41} w={2} h={2} c={pink} />
      </g>
    );
  },
  plant_cactus: () => (
    <g>
      <R x={176} y={136} w={18} h={2} c="#1a1030" o={0.4} />
      <R x={178} y={124} w={14} h={12} c="#b0603a" /><R x={178} y={124} w={14} h={2} c="#c97a52" />
      <R x={182} y={100} w={6} h={24} c="#3d8b5a" /><R x={182} y={100} w={2} h={24} c="#56a874" />
      <R x={178} y={108} w={4} h={3} c="#3d8b5a" /><R x={178} y={104} w={3} h={5} c="#3d8b5a" />
      <R x={188} y={112} w={4} h={3} c="#3d8b5a" /><R x={190} y={106} w={3} h={7} c="#3d8b5a" />
      <R x={184} y={98} w={2} h={2} c="#ff7aa8" />
    </g>
  ),
  plant_monstera: () => (
    <g className="room-sway">
      <R x={174} y={136} w={22} h={2} c="#1a1030" o={0.4} />
      <R x={176} y={122} w={18} h={14} c="#d9c6ad" /><R x={176} y={122} w={18} h={2} c="#efe2cf" />
      <R x={184} y={104} w={2} h={18} c="#2f6b44" />
      <R x={174} y={96} w={12} h={10} c="#2f7d4f" /><R x={176} y={98} w={2} h={2} c="#1f5a38" /><R x={180} y={100} w={2} h={3} c="#1f5a38" />
      <R x={185} y={90} w={12} h={12} c="#3fa36a" /><R x={189} y={94} w={2} h={3} c="#2f7d4f" /><R x={193} y={92} w={2} h={2} c="#2f7d4f" />
      <R x={176} y={108} w={9} h={8} c="#3fa36a" /><R x={186} y={106} w={10} h={8} c="#2f7d4f" />
    </g>
  ),
  poster_movie: () => (
    <g>
      <R x={24} y={22} w={36} h={50} c="#120a22" />
      <R x={26} y={24} w={32} h={46} c="#2a1a5c" />
      <R x={26} y={44} w={32} h={14} c="#c2407a" /><R x={26} y={54} w={32} h={16} c="#ff8a3d" />
      <R x={36} y={40} w={12} h={6} c="#ffd27a" />
      <R x={30} y={46} w={2} h={24} c="#1a1034" /><R x={27} y={44} w={8} h={3} c="#1a1034" />
      <R x={44} y={52} w={10} h={18} c="#1a1034" /><R x={48} y={48} w={2} h={4} c="#1a1034" />
      <R x={29} y={28} w={26} h={3} c="#fff3c4" /><R x={33} y={33} w={18} h={2} c="#ff5fa2" />
    </g>
  ),
  map_nyc: () => (
    <g>
      <R x={18} y={26} w={48} h={44} c="#8a6a3a" />
      <R x={20} y={28} w={44} h={40} c="#e9dcc0" />
      <R x={20} y={28} w={10} h={40} c="#8fc3e0" /><R x={52} y={28} w={12} h={40} c="#8fc3e0" />
      <R x={30} y={30} w={10} h={36} c="#efe4cc" /><R x={34} y={40} w={4} h={10} c="#7cbf86" />
      <R x={40} y={44} w={12} h={22} c="#efe4cc" />
      {[[33, 56], [36, 34], [45, 50], [48, 60], [37, 62]].map(([x, y], i) => <R key={i} x={x} y={y} w={2} h={2} c="#d8344f" />)}
    </g>
  ),
  curtains_velvet: () => (
    <g>
      <R x={90} y={12} w={84} h={2} c="#c9a46a" /><R x={88} y={11} w={4} h={4} c="#e0c088" /><R x={172} y={11} w={4} h={4} c="#e0c088" />
      <R x={92} y={14} w={12} h={92} c="#8e1b3a" /><R x={160} y={14} w={12} h={92} c="#8e1b3a" />
      {[95, 99].map((x) => <R key={x} x={x} y={14} w={1} h={92} c="#6a1229" />)}
      {[163, 167].map((x) => <R key={x} x={x} y={14} w={1} h={92} c="#6a1229" />)}
      <R x={92} y={14} w={2} h={92} c="#b42446" /><R x={170} y={14} w={2} h={92} c="#b42446" />
      <R x={92} y={66} w={12} h={3} c="#c9a46a" /><R x={160} y={66} w={12} h={3} c="#c9a46a" />
    </g>
  ),
  record_player: ({ on }) => (
    <g>
      <R x={362} y={136} w={38} h={2} c="#1a1030" o={0.4} />
      <R x={364} y={108} w={34} h={28} c="#7a4a35" /><R x={364} y={108} w={34} h={2} c="#9a6249" />
      {[0, 1, 2, 3, 4].map((i) => <R key={i} x={367 + i * 6} y={114} w={4} h={18} c="#e9dcc0" o={0.25 + (i % 2) * 0.2} />)}
      <R x={366} y={100} w={30} h={8} c="#2a1c45" />
      <g className={on ? 'room-spin' : undefined}><R x={369} y={101} w={16} h={6} c="#111018" /><R x={375} y={103} w={4} h={2} c="#d8344f" /></g>
      <R x={388} y={101} w={2} h={2} c="#c9d3e6" /><R x={385} y={103} w={4} h={1} c="#c9d3e6" />
      {on && <g className="room-notes"><R x={372} y={90} w={2} h={4} c="#fff3c4" /><R x={374} y={88} w={3} h={1} c="#fff3c4" /><R x={384} y={84} w={2} h={4} c="#ff8fa1" /></g>}
    </g>
  ),
  arcade: () => (
    <g>
      <R x={404} y={136} w={32} h={2} c="#1a1030" o={0.4} />
      <R x={406} y={64} w={28} h={72} c="#2b1f55" /><R x={406} y={64} w={28} h={2} c="#4a3a80" />
      <R x={404} y={64} w={3} h={72} c="#ff5fa2" /><R x={433} y={64} w={3} h={72} c="#5ee6ff" />
      <R x={409} y={68} w={22} h={7} c="#ffd27a" /><R x={415} y={70} w={10} h={3} c="#d8344f" />
      <R x={409} y={78} w={22} h={20} c="#0f0a1c" />
      <R x={411} y={80} w={18} h={16} c="#163a4a" className="room-flicker" />
      <R x={414} y={86} w={3} h={3} c="#ff5fa2" /><R x={420} y={90} w={6} h={2} c="#5ee6ff" />
      <R x={408} y={100} w={24} h={8} c="#3c2b6c" />
      <R x={413} y={98} w={2} h={4} c="#e8e0f0" /><R x={412} y={97} w={4} h={2} c="#d8344f" />
      <R x={422} y={102} w={3} h={2} c="#ffd27a" /><R x={427} y={102} w={3} h={2} c="#5ee6ff" />
      <R x={411} y={112} w={18} h={9} c="#f3ece0" /><R x={413} y={114} w={14} h={1} c="#d8344f" /><R x={413} y={117} w={10} h={1} c="#9a8fb0" />
    </g>
  ),
  piggy: () => (
    <g>
      <R x={118} y={136} w={24} h={2} c="#1a1030" o={0.4} />
      <R x={120} y={124} w={20} h={12} c="#ff9ec4" /><R x={120} y={124} w={20} h={2} c="#ffc4db" />
      <R x={138} y={127} w={4} h={5} c="#ff7aa8" /><R x={122} y={121} w={3} h={3} c="#ff7aa8" />
      <R x={127} y={123} w={5} h={1} c="#b0306a" /><R x={134} y={127} w={1} h={1} c="#2a1c45" />
      <R x={123} y={136} w={2} h={2} c="#ff7aa8" o={0.8} /><R x={134} y={136} w={2} h={2} c="#ff7aa8" o={0.8} />
    </g>
  ),
  safe_gold: () => (
    <g>
      <R x={112} y={136} w={36} h={2} c="#1a1030" o={0.4} />
      <R x={114} y={106} w={32} h={30} c="#d4a73a" /><R x={114} y={106} w={32} h={2} c="#f2c14e" />
      <R x={117} y={109} w={26} h={24} c="#b8892a" />
      <R x={126} y={115} w={8} h={8} c="#7a5a1a" /><R x={129} y={118} w={2} h={2} c="#f2c14e" />
      <R x={138} y={117} w={2} h={6} c="#f2c14e" />
      <R x={117} y={109} w={4} h={1} c="#fff3c4" />
    </g>
  ),
};

export function ItemSprite({ itemKey, on }: { itemKey: string; on: boolean }) {
  const draw = sprites[itemKey];
  return draw ? <>{draw({ on })}</> : null;
}

/** Shared defs: the warm glow of a light, and the neon bloom. */
export function RoomDefs() {
  return (
    <defs>
      <radialGradient id="room-glow">
        <stop offset="0" stopColor="#ffd9a0" stopOpacity="0.55" />
        <stop offset="1" stopColor="#ffd9a0" stopOpacity="0" />
      </radialGradient>
      <filter id="room-neon" x="-20%" y="-40%" width="140%" height="180%">
        <feGaussianBlur stdDeviation="1.2" result="b" />
        <feMerge><feMergeNode in="b" /><feMergeNode in="b" /><feMergeNode in="SourceGraphic" /></feMerge>
      </filter>
    </defs>
  );
}
