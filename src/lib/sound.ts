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
};
