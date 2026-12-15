/** Errors as a person should read them: the server's own sentences pass through, the plumbing does not. */
const GENERIC = 'Something went wrong. Try again.';
const OFFLINE = 'No connection. Check your internet and try again.';

const messageOf = (e: unknown): string =>
  typeof e === 'string' ? e : e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message ?? '') : '';
const codeOf = (e: unknown): string =>
  e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code ?? '') : '';

export function isNetworkError(e: unknown): boolean {
  return /failed to fetch|load failed|networkerror|network request failed|fetch failed|err_internet_disconnected|the internet connection appears to be offline/i.test(messageOf(e));
}

const BY_MESSAGE: [RegExp, string][] = [
  [/invalid login credentials/i, 'Wrong email or password.'],
  [/user already registered|already been registered/i, 'That email already has a player. Sign in instead.'],
  [/email not confirmed/i, 'Confirm your email first: open the link we sent you.'],
  [/rate limit|too many requests/i, 'Too many tries. Wait a minute and try again.'],
  [/jwt expired|invalid jwt|refresh token/i, 'Your session expired. Sign in again.'],
  [/row-level security|permission denied/i, "That isn't yours to change."],
  [/payload too large|entity too large|exceeded the maximum allowed size/i, 'That photo is too big. Pick a smaller one.'],
];
const BY_CODE: Record<string, string> = {
  '23505': 'That is already saved.',
  '22001': 'That is too long. Shorten it and try again.',
  '23503': 'That was just changed on the other phone. Try again in a moment.',
  '23514': 'That value is not allowed.',
  '22P02': 'That value is not allowed.',
};

export function friendlyError(e: unknown): string {
  const msg = messageOf(e).trim();
  if (!msg) return GENERIC;
  if (isNetworkError(e)) return OFFLINE;
  for (const [re, text] of BY_MESSAGE) if (re.test(msg)) return text;
  const code = codeOf(e);
  // raised by our own rules (plain refusals or "not allowed"), written for people; real row-security errors were caught above
  if (code === 'P0001' || code === '42501') return msg;
  if (BY_CODE[code]) return BY_CODE[code];
  if (/^[0-9A-Z]{5}$/.test(code) || /^PGRST/.test(code)) return GENERIC;
  if (/duplicate key|violates|constraint|relation "|column "|syntax error|function .*does not exist/i.test(msg)) return GENERIC;
  return msg;
}
