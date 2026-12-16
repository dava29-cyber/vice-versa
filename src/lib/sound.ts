/** Tiny synthesized sound effects: no audio files needed. */
let ctx: AudioContext | null = null;
const MUTE_KEY = 'vv-muted';

export const isMuted = () => localStorage.getItem(MUTE_KEY) === '1';
export const setMuted = (m: boolean) => localStorage.setItem(MUTE_KEY, m ? '1' : '0');

function ac(): AudioContext | null {
  if (isMuted()) return null;
  try {
    ctx ??= new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)();
    if (ctx.state === 'suspended') void ctx.resume();
    return ctx;
  } catch {
    return null;
  }
}

function tone(freq: number, start: number, dur: number, type: OscillatorType = 'sine', vol = 0.15, slideTo?: number) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + start;
  const o = a.createOscillator();
  const g = a.createGain();
  o.type = type;
  o.frequency.setValueAtTime(freq, t);
  if (slideTo) o.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(vol, t + 0.02);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(g).connect(a.destination);
  o.start(t);
  o.stop(t + dur + 0.05);
}

/** A burst of filtered noise: splashes, explosions, the rattle of a pocket. */
function noise(start: number, dur: number, vol: number, freq: number, q = 1, type: BiquadFilterType = 'lowpass', slideTo?: number) {
  const a = ac();
  if (!a) return;
  const t = a.currentTime + start;
  const len = Math.max(1, Math.floor(a.sampleRate * dur));
  const buf = a.createBuffer(1, len, a.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = a.createBufferSource();
  src.buffer = buf;
  const f = a.createBiquadFilter();
  f.type = type; f.Q.value = q;
  f.frequency.setValueAtTime(freq, t);
  if (slideTo) f.frequency.exponentialRampToValueAtTime(slideTo, t + dur);
  const g = a.createGain();
  g.gain.setValueAtTime(vol, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(a.destination);
  src.start(t);
}

/** Notes of a pentatonic scale, so rising combos always sound in tune. */
const PENTA = [0, 2, 4, 7, 9];
const note = (step: number, base = 392) => base * 2 ** ((Math.floor(step / 5) * 12 + PENTA[((step % 5) + 5) % 5]) / 12);

export const sfx = {
  /** Unlock audio on iOS: call from the first tap. */
  unlock() { ac(); },
  /** Barely there: a low, quiet tick for a few buttons. Page switches are silent. */
  tap() { tone(220, 0, 0.05, 'sine', 0.012, 180); },
  open() { tone(500, 0, 0.12, 'triangle', 0.08, 900); },
  incoming() {
    for (let r = 0; r < 2; r++) {
      for (let i = 0; i < 6; i++) tone(i % 2 ? 1320 : 1760, r * 0.9 + i * 0.06, 0.06, 'square', 0.05);
    }
  },
  passed() {
    [392, 523.25, 659.25, 783.99].forEach((f, i) => tone(f, i * 0.09, 1.4 - i * 0.1, 'sawtooth', 0.05));
    tone(98, 0, 1.6, 'sine', 0.25, 49);
    [1046.5, 1318.5].forEach((f, i) => tone(f, 0.45 + i * 0.12, 0.9, 'triangle', 0.05));
  },
  failed() { tone(220, 0, 0.9, 'sawtooth', 0.08, 80); tone(110, 0, 1.2, 'sine', 0.2, 50); },
  cash() { tone(1568, 0, 0.08, 'square', 0.05); tone(2093, 0.08, 0.25, 'square', 0.05); },
  levelUp() { [523.25, 659.25, 783.99, 1046.5, 1318.5].forEach((f, i) => tone(f, i * 0.08, 0.5, 'triangle', 0.08)); },
  /** The safehouse record player: a short, soft lo-fi phrase. */
  record() {
    const notes = [261.63, 329.63, 392, 329.63, 293.66, 349.23, 440, 349.23, 261.63, 329.63, 392, 523.25];
    notes.forEach((f, i) => tone(f, i * 0.28, 0.5, 'triangle', 0.035));
    [130.81, 146.83, 130.81].forEach((f, i) => tone(f, i * 1.12, 1.1, 'sine', 0.05));
  },
  /** A soft switch click (lamps, the TV). */
  click() { tone(900, 0, 0.03, 'square', 0.015, 600); },

  // ── arcade ──
  /** Skyline: a floor lands. Higher floors ring a little higher. */
  stack(level: number) { tone(note(level % 15, 196), 0, 0.16, 'triangle', 0.09); noise(0, 0.06, 0.05, 900); },
  /** Skyline: a perfect drop; the chime climbs with the streak. */
  perfect(streak: number) { const f = note(Math.min(streak, 14) + 2, 523.25); tone(f, 0, 0.35, 'triangle', 0.08); tone(f * 2, 0.04, 0.3, 'sine', 0.04); },
  /** Skyline: an overhang breaks off. */
  chop() { noise(0, 0.12, 0.09, 1800, 0.8, 'bandpass', 500); },
  /** Skyline: the floor misses and falls. */
  topple() { tone(330, 0, 0.7, 'triangle', 0.07, 70); noise(0.45, 0.4, 0.12, 300); },
  /** Sea Battle: a shell hits water. */
  splash() { noise(0, 0.5, 0.11, 2400, 0.7, 'lowpass', 300); tone(700, 0, 0.12, 'sine', 0.03, 240); },
  /** Sea Battle: a hit. */
  boom() { noise(0, 0.7, 0.3, 900, 0.8, 'lowpass', 60); tone(90, 0, 0.6, 'sine', 0.25, 40); },
  /** Sea Battle: a ship goes down. */
  sink() { this.boom(); [220, 185, 147, 110].forEach((f, i) => tone(f, 0.35 + i * 0.16, 0.4, 'sawtooth', 0.04, f * 0.7)); },
  /** Pool: two balls touch; louder for harder hits. */
  clack(v: number) { const vol = Math.min(0.22, 0.02 + v * 0.0006); tone(2600 + Math.random() * 500, 0, 0.035, 'square', vol * 0.35); noise(0, 0.03, vol, 5000, 1, 'highpass'); },
  /** Pool: a ball hits a cushion. */
  cushion(v: number) { noise(0, 0.08, Math.min(0.16, 0.015 + v * 0.0004), 380, 0.8); },
  /** Pool: a ball drops into a pocket. */
  pocket() { tone(140, 0, 0.18, 'sine', 0.18, 70); noise(0.02, 0.22, 0.08, 600, 1, 'bandpass', 200); },
  /** Pool: the cue strikes. */
  cue(power: number) { noise(0, 0.05, 0.05 + power * 0.12, 3000, 1, 'bandpass'); tone(500, 0, 0.04, 'triangle', 0.05); },
  /** Your turn in a game. */
  yourTurn() { tone(784, 0, 0.12, 'triangle', 0.06); tone(1046.5, 0.1, 0.18, 'triangle', 0.06); },
  win() { [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => tone(f, i * 0.1, 0.6, 'triangle', 0.08)); },
  lose() { [392, 349.23, 311.13, 261.63].forEach((f, i) => tone(f, i * 0.14, 0.5, 'triangle', 0.06)); },
};
