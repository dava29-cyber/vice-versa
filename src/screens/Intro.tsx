import { useEffect, useRef, useState } from 'react';
import { PixelHalf, TinyHeart } from '../art/PixelHeart';
import { Logo } from './Onboarding';
import '../styles/intro.css';

/** Total length of the journey, in ms. Every keyframe in intro.css is a percentage of it. */
export const INTRO_MS = 6400;
/** Later launches: just the two halves meeting. */
export const SHORT_INTRO_MS = 1500;
const PLAYED_KEY = 'vv-intro-played'; // this session (an in-app reload plays nothing)
const SEEN_KEY = 'vv-intro-seen'; // this device has seen the whole journey once

export type IntroMode = 'full' | 'short';

/** The full journey on the first launch on a device, the short union after that, nothing after an in-session
 *  reload, under automation or with reduced motion. `?intro` forces the full one and `?intro=short` the short one. */
export function shouldPlayIntro(): IntroMode | null {
  const force = location.search.match(/[?&]intro(=short)?\b/);
  if (force) return force[1] ? 'short' : 'full';
  try {
    if (sessionStorage.getItem(PLAYED_KEY)) return null;
    if (navigator.webdriver) return null;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return null;
    return localStorage.getItem(SEEN_KEY) ? 'short' : 'full';
  } catch {
    return null; // storage blocked: never risk a loop of intros
  }
}

const CREAM = '#fff3c4';
const INK = '#2a1748';

/**
 * Love across time and distance, in one continuous shot: a note travels down the same dashed road
 * by bird, horse carriage, airplane, car and phone, and lands as the two halves of the cover heart,
 * which come together.
 */
export function Intro({ mode = 'full', onDone }: { mode?: IntroMode; onDone: () => void }) {
  const short = mode === 'short';
  const [leaving, setLeaving] = useState(false);
  const done = useRef(false);
  const finish = () => {
    if (done.current) return;
    done.current = true;
    setLeaving(true);
    setTimeout(onDone, 380);
  };
  useEffect(() => {
    try {
      sessionStorage.setItem(PLAYED_KEY, '1');
      if (!short) localStorage.setItem(SEEN_KEY, '1');
    } catch { /* private mode: fine */ }
    const t = setTimeout(finish, short ? SHORT_INTRO_MS : INTRO_MS);
    return () => clearTimeout(t);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className={`intro ${short ? 'short' : ''} ${leaving ? 'leaving' : ''}`} onClick={finish} role="img"
      aria-label={short ? 'VICE VERSA' : 'VICE VERSA: a love letter travels by bird, carriage, steam train, plane, car and phone, until two heart halves join'}>
      {!short && <div className="intro-sky dawn" />}
      {!short && <div className="intro-sky dusk" />}
      <div className="intro-sky night" />
      {!short && (
        <>
          <div className="intro-hills" />
          <div className="intro-city" />
          <div className="intro-ground" />
          <div className="intro-road" />
          <div className="intro-streak" />
          <div className="intro-traveller">
            <Bird />
            <Carriage />
            <Train />
            <Plane />
            <Car />
            <Phone />
            <svg className="iv iv-env" viewBox="0 0 200 160"><g className="env"><Envelope /></g></svg>
          </div>
        </>
      )}

      <div className="intro-union">
        <div className="intro-glow" />
        <svg className="intro-heart" viewBox="-3 -4 22 20" shapeRendering="crispEdges">
          <g className="hearts">
            <g className="path">{[-2.5, -0.5, 1.5, 3.5, 5.5, 7.5, 9.5, 11.5, 13.5].map((y) => <rect key={y} x={7.6} y={y} width={0.8} height={0.8} fill={CREAM} />)}</g>
            <PixelHalf side="left" className="half-l" />
            <PixelHalf side="right" className="half-r" />
          </g>
        </svg>
        <div className="intro-logo"><Logo size={44} /></div>
      </div>

      {!short && <div className="intro-bars" />}
      {!short && <button className="intro-skip hud" onClick={(e) => { e.stopPropagation(); finish(); }}>Skip</button>}
    </div>
  );
}

function Envelope() {
  return (
    <g>
      <rect x={-9} y={-6} width={18} height={12} rx={1.6} fill={CREAM} stroke="#e8628f" strokeWidth={1.1} />
      <path d="M-9 -6 L0 1.5 L9 -6" fill="none" stroke="#e8628f" strokeWidth={1.1} strokeLinejoin="round" />
      <circle cx={0} cy={1.5} r={2.1} fill="#ff3d7f" />
    </g>
  );
}

const Wheel = ({ cx, cy, r }: { cx: number; cy: number; r: number }) => (
  <g className="wheel" style={{ transformOrigin: `${cx}px ${cy}px` }}>
    <circle cx={cx} cy={cy} r={r - 1.4} fill="none" stroke={CREAM} strokeWidth={2.8} />
    {[0, 45, 90, 135].map((a) => (
      <line key={a} x1={cx - (r - 2) * Math.cos((a * Math.PI) / 180)} y1={cy - (r - 2) * Math.sin((a * Math.PI) / 180)}
        x2={cx + (r - 2) * Math.cos((a * Math.PI) / 180)} y2={cy + (r - 2) * Math.sin((a * Math.PI) / 180)} stroke={CREAM} strokeWidth={1.2} />
    ))}
    <circle cx={cx} cy={cy} r={2.6} fill={CREAM} />
  </g>
);

function Bird() {
  return (
    <svg className="iv iv-bird" viewBox="0 0 200 160">
      <g className="bob">
        <path className="wing far" d="M104 68 C 98 50, 86 38, 70 34 C 80 46, 86 56, 92 70 Z" fill={CREAM} opacity={0.55} />
        <path d="M78 70 L57 63 L60 79 L79 76 Z" fill={CREAM} />
        <ellipse cx={101} cy={72} rx={26} ry={11} fill={CREAM} transform="rotate(-8 101 72)" />
        <circle cx={126} cy={63} r={8} fill={CREAM} />
        <path d="M133 61.5 L142 64.5 L133.5 66.5 Z" fill="#ffb27a" />
        <circle cx={128.5} cy={61.5} r={1.4} fill={INK} />
        <path className="wing near" d="M100 69 C 92 48, 76 34, 56 30 C 68 44, 78 58, 86 72 Z" fill={CREAM} />
        <line x1={100} y1={82} x2={100} y2={90} stroke={CREAM} strokeWidth={1.3} />
      </g>
    </svg>
  );
}

function Carriage() {
  return (
    <svg className="iv iv-carriage" viewBox="0 0 200 160">
      {/* horse */}
      <path d="M130 92 C 122 96, 118 104, 121 112" fill="none" stroke={CREAM} strokeWidth={4} strokeLinecap="round" />
      {[136, 143, 163, 170].map((x, i) => (
        <line key={x} className={`leg ${i % 2 ? 'b' : 'a'}`} x1={x} y1={100} x2={x + (i < 2 ? -3 : 3)} y2={129} stroke={CREAM} strokeWidth={3.6} strokeLinecap="round" style={{ transformOrigin: `${x}px 100px` }} />
      ))}
      <ellipse cx={153} cy={96} rx={24} ry={11} fill={CREAM} />
      <path d="M165 92 L175 71 L184 73 L177 97 Z" fill={CREAM} />
      <path d="M173 70 C 180 69, 188 74, 193 79 L190 85 C 184 83, 178 80, 175 79 Z" fill={CREAM} />
      <path d="M175 71 L177 62 L181 70 Z" fill={CREAM} />
      <path d="M171 74 C 167 80, 165 86, 164 92" fill="none" stroke="#ffb27a" strokeWidth={2.4} strokeLinecap="round" />
      {/* shafts */}
      <line x1={100} y1={104} x2={142} y2={98} stroke={CREAM} strokeWidth={2.2} />
      {/* carriage */}
      <rect x={31} y={55} width={78} height={7} rx={3.5} fill={CREAM} />
      <path d="M36 70 Q36 62 44 62 L96 62 Q104 62 104 70 L104 104 L36 104 Z" fill={CREAM} />
      <rect x={46} y={70} width={22} height={17} rx={2.5} fill={INK} />
      <rect x={76} y={70} width={18} height={17} rx={2.5} fill={INK} />
      <circle cx={109} cy={78} r={3} fill="#ffd47a" />
      <Wheel cx={52} cy={114} r={16} />
      <Wheel cx={92} cy={118} r={12} />
    </svg>
  );
}

function Train() {
  return (
    <svg className="iv iv-train" viewBox="0 0 200 160">
      {/* smoke */}
      <circle className="puff" cx={165} cy={50} r={6} fill={CREAM} opacity={0.7} />
      <circle className="puff p2" cx={165} cy={50} r={6} fill={CREAM} opacity={0.7} />
      <circle className="puff p3" cx={165} cy={50} r={6} fill={CREAM} opacity={0.7} />
      {/* mail coach: the note rides in its window */}
      <rect x={10} y={62} width={76} height={6} rx={3} fill={CREAM} />
      <rect x={14} y={68} width={68} height={46} rx={3} fill={CREAM} />
      <rect x={20} y={76} width={22} height={20} rx={2} fill={INK} />
      <rect x={46} y={76} width={22} height={20} rx={2} fill={INK} />
      <rect x={14} y={104} width={68} height={2.4} fill={INK} opacity={0.35} />
      <line x1={82} y1={110} x2={94} y2={110} stroke={CREAM} strokeWidth={2.4} />
      {/* locomotive */}
      <rect x={88} y={56} width={38} height={7} rx={2} fill={CREAM} />
      <rect x={92} y={63} width={30} height={51} fill={CREAM} />
      <rect x={98} y={70} width={18} height={16} rx={2} fill={INK} />
      <rect x={120} y={80} width={58} height={30} rx={10} fill={CREAM} />
      <path d="M160 82 L160 64 L156 58 L174 58 L170 64 L170 82 Z" fill={CREAM} />
      <path d="M134 80 Q134 70 142 70 Q150 70 150 80 Z" fill={CREAM} />
      <rect x={176} y={84} width={8} height={24} rx={3} fill={CREAM} />
      <circle cx={186} cy={90} r={3.2} fill="#ffd47a" />
      <path d="M178 110 L196 128 L170 128 Z" fill={CREAM} />
      <rect x={96} y={110} width={74} height={4} fill={INK} opacity={0.35} />
      <Wheel cx={30} cy={121} r={9} />
      <Wheel cx={66} cy={121} r={9} />
      <Wheel cx={110} cy={118} r={12} />
      <Wheel cx={138} cy={118} r={12} />
      <Wheel cx={163} cy={122} r={8} />
      <line className="rod" x1={110} y1={118} x2={138} y2={118} stroke="#ffb27a" strokeWidth={2.6} strokeLinecap="round" />
    </svg>
  );
}

function Plane() {
  return (
    <svg className="iv iv-plane" viewBox="0 0 200 160">
      <g className="bob">
        <line x1={34} y1={72} x2={22} y2={74} stroke={CREAM} strokeWidth={1} opacity={0.8} />
        <path d="M104 64 L94 53 L101 53 L116 64 Z" fill={CREAM} opacity={0.6} />
        <path d="M37 70 L29 44 L40 44 L58 64 Z" fill={CREAM} />
        <path d="M32 72 Q42 61 70 61 L150 61 Q172 61 181 70 Q172 79 150 80 L62 80 Q42 80 32 72 Z" fill={CREAM} />
        {[72, 82, 92, 102, 112, 122, 132, 142].map((x) => <circle key={x} cx={x} cy={67.5} r={1.9} fill={INK} />)}
        <path d="M160 63 Q170 63 175 68 L160 68 Z" fill={INK} />
        <path d="M100 74 L80 100 L93 100 L123 75 Z" fill={CREAM} />
        <ellipse cx={42} cy={73} rx={13} ry={2.6} fill={CREAM} />
        <circle cx={183} cy={70} r={3.2} fill={CREAM} />
        <ellipse className="prop" cx={184} cy={70} rx={2.2} ry={15} fill={CREAM} opacity={0.4} />
      </g>
    </svg>
  );
}

function Car() {
  return (
    <svg className="iv iv-car" viewBox="0 0 200 160">
      <defs>
        <linearGradient id="beam" x1="0" x2="1"><stop offset="0" stopColor={CREAM} stopOpacity=".55" /><stop offset="1" stopColor={CREAM} stopOpacity="0" /></linearGradient>
      </defs>
      <path d="M184 104 L240 92 L240 124 Z" fill="url(#beam)" />
      <path d="M22 113 Q22 101 36 99 L62 96 Q75 78 96 76 L130 76 Q146 78 157 96 L177 100 Q187 102 187 112 L187 118 Q187 122 181 122 L28 122 Q22 122 22 118 Z" fill={CREAM} />
      <path d="M71 96 Q81 83 96 81.5 L112 81.5 L112 96 Z" fill={INK} />
      <path d="M117 81.5 L128 81.5 Q141 83.5 149 96 L117 96 Z" fill={INK} />
      <rect x={22} y={104} width={3.5} height={7} rx={1} fill="#ff3d7f" />
      <rect x={182} y={104} width={5} height={5} rx={1.5} fill="#ffd47a" />
      <circle cx={56} cy={118} r={14.5} fill={INK} />
      <circle cx={154} cy={118} r={14.5} fill={INK} />
      <Wheel cx={56} cy={118} r={11} />
      <Wheel cx={154} cy={118} r={11} />
    </svg>
  );
}

function Phone() {
  return (
    <svg className="iv iv-phone" viewBox="0 0 200 160">
      <defs>
        <radialGradient id="screen" cx=".5" cy=".45" r=".7"><stop offset="0" stopColor="#6b2c7a" /><stop offset="1" stopColor="#1a0b2e" /></radialGradient>
      </defs>
      <rect x={66} y={16} width={68} height={114} rx={13} fill={CREAM} />
      <rect x={71} y={24} width={58} height={98} rx={8} fill="url(#screen)" />
      <rect x={92} y={27} width={16} height={4} rx={2} fill={CREAM} />
      <g className="screen-heart"><TinyHeart x={100 - 8 * 1.6} y={72 - 6 * 1.6} cell={1.6} /></g>
      <rect className="screen-flash" x={71} y={24} width={58} height={98} rx={8} fill={CREAM} />
    </svg>
  );
}
