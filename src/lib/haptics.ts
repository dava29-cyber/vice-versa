/**
 * Small taps you feel. Android: the vibration API. iPhone has no vibration API in the browser, but from
 * iOS 18 flipping a native switch gives the system's light tap, so we flip a hidden one (needs a user gesture).
 */
type Kind = 'light' | 'medium' | 'heavy' | 'success' | 'fail';
const PATTERN: Record<Kind, number | number[]> = { light: 8, medium: 16, heavy: [30, 40, 30], success: [12, 60, 12], fail: [40, 50, 60] };

let label: HTMLLabelElement | null = null;
function iosSwitch() {
  if (label || typeof document === 'undefined') return label;
  label = document.createElement('label');
  label.setAttribute('aria-hidden', 'true');
  label.style.cssText = 'position:fixed;left:-100px;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  const input = document.createElement('input');
  input.type = 'checkbox';
  input.setAttribute('switch', '');
  input.tabIndex = -1;
  label.appendChild(input);
  document.body.appendChild(label);
  return label;
}

export function haptic(kind: Kind = 'light') {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator && typeof navigator.vibrate === 'function') {
      navigator.vibrate(PATTERN[kind]);
      return;
    }
    const l = iosSwitch();
    if (!l) return;
    l.click();
    if (kind === 'heavy' || kind === 'fail') setTimeout(() => l.click(), 90);
  } catch {
    /* no haptics here */
  }
}
