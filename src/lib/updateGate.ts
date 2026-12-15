// A new version of the app waits until the person isn't in the middle of something:
// no sheet, confirmation, composer, overlay or map picker open, no field being typed in, nothing being saved.
let inFlight = 0;

/** Marks work that must not be cut short by an update; call the returned function when it ends. */
export function markBusy(): () => void {
  inFlight++;
  let done = false;
  return () => { if (!done) { done = true; inFlight = Math.max(0, inFlight - 1); } };
}

export function appIsIdle(doc: Document = document): boolean {
  if (inFlight > 0) return false;
  if (doc.querySelector('.sheet-wrap, .confirm-wrap, .composer, .ov, .lightbox, .pick-top')) return false;
  const a = doc.activeElement as HTMLElement | null;
  if (a && (a.tagName === 'INPUT' || a.tagName === 'TEXTAREA' || a.isContentEditable)) return false;
  return true;
}
