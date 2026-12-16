// The answer to a date, as a face: a happy one for yes, a sad one for no. Our own drawing, about 1.6 s,
// still when the phone asks for less motion. A tap closes it.
import { useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useStore } from '../store';
import { fill, useT } from '../i18n';

export function Mood() {
  const t = useT();
  const s = useStore();
  const m = s.mood;
  useEffect(() => {
    if (!m) return;
    const timer = window.setTimeout(() => s.showMood(null), m.note ? 4000 : 2200);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [m]);
  if (!m) return null;
  const happy = m.kind === 'happy';
  // the one who asked hears who answered; the one who answered sees their own answer
  const text = m.who ? fill(happy ? t.calendar.inviteSaidYes : t.calendar.inviteSaidNo, { name: m.who }) : happy ? t.calendar.inviteYes : t.calendar.inviteNo;
  return createPortal(
    <div className={`mood mood-${m.kind}`} data-mood={m.kind} role="status" aria-label={text} onClick={() => s.showMood(null)}>
      <svg className="mood-face" viewBox="0 0 120 120" aria-hidden>
        <defs>
          <radialGradient id="moodFill" cx="40%" cy="35%" r="70%">
            <stop offset="0" stopColor={happy ? '#ffe680' : '#b9c7ff'} />
            <stop offset="1" stopColor={happy ? '#ff9f3d' : '#6f7cff'} />
          </radialGradient>
        </defs>
        <circle cx="60" cy="60" r="50" fill="url(#moodFill)" />
        {happy ? (
          <>
            <path className="mood-eye" d="M38 52 q6 -9 12 0" />
            <path className="mood-eye" d="M70 52 q6 -9 12 0" />
            <path className="mood-mouth" d="M36 68 q24 26 48 0" />
            <circle className="mood-blush" cx="34" cy="70" r="6" />
            <circle className="mood-blush" cx="86" cy="70" r="6" />
          </>
        ) : (
          <>
            <path className="mood-eye" d="M38 56 q6 -5 12 0" />
            <path className="mood-eye" d="M70 56 q6 -5 12 0" />
            <path className="mood-mouth" d="M40 86 q20 -16 40 0" />
            <path className="mood-tear" d="M44 62 q-5 9 0 12 q5 -3 0 -12z" />
          </>
        )}
      </svg>
      {happy && <div className="mood-sparks" aria-hidden>{Array.from({ length: 8 }, (_, i) => <i key={i} style={{ ['--a' as string]: `${i * 45}deg` }} />)}</div>}
      <div className="mood-text display">{text}</div>
      <div className="mood-title hud">{m.title}</div>
      {m.note && <div className="mood-note">{m.note}</div>}
    </div>,
    document.body,
  );
}
