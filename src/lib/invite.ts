/** Invites for the closed beta: a code in a link, couple codes told from beta codes, the password link, first steps. */

const CODE = /^[A-Z0-9]{6,16}$/;
// the server's alphabet for couple codes (public.new_invite_code): no 0, 1, I, O
const COUPLE = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{8}$/;
const KEY = 'vv-invite';

/** A code from ?join= (a partner's link) or ?invite= (ours), upper case; null when there is none or it is not a code. */
export function inviteFromSearch(search: string): string | null {
  const q = new URLSearchParams(search);
  const raw = (q.get('join') ?? q.get('invite') ?? '').trim().toUpperCase();
  return CODE.test(raw) ? raw : null;
}

export const isInviteCode = (code: string) => CODE.test(code.trim().toUpperCase());
export const isCoupleCode = (code: string) => COUPLE.test(code.trim().toUpperCase());

export const inviteLink = (origin: string, code: string) => `${origin}/?join=${encodeURIComponent(code.trim().toUpperCase())}`;

/** The code this phone came with, kept until the person is in a couple. */
export function pendingInvite(): string {
  const fromUrl = inviteFromSearch(location.search);
  try {
    if (fromUrl) localStorage.setItem(KEY, fromUrl);
    return fromUrl ?? localStorage.getItem(KEY) ?? '';
  } catch {
    return fromUrl ?? '';
  }
}
export function rememberInvite(code: string) {
  try { if (code.trim()) localStorage.setItem(KEY, code.trim().toUpperCase()); } catch { /* private mode */ }
}
export function forgetInvite() {
  try { localStorage.removeItem(KEY); } catch { /* private mode */ }
}

/** Opened from the "reset your password" email. */
export function recoveryError(search: string, hash: string) {
  const q = new URLSearchParams(search);
  const fragment = new URLSearchParams(hash.replace(/^#/, ''));
  return q.get('reset') === '1' && [q, fragment].some((p) => p.has('error') || p.has('error_code'));
}

export const isRecovery = (search: string, hash: string) =>
  !recoveryError(search, hash) && (new URLSearchParams(search).get('reset') === '1' || /(^|[#&])type=recovery(&|$)/.test(hash));

/** The three first steps of a new couple, from what the world already holds (nothing is tracked for it). */
export function startSteps(w: { partner: boolean; missions: number; events: number }) {
  const s = { invite: w.partner, mission: w.missions > 0, plan: w.events > 0 };
  return { ...s, done: s.invite && s.mission && s.plan };
}
