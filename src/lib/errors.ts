/** Errors as a person should read them, in their language: the server's own sentences are translated by their exact
 * English text (see `errors.server` in src/i18n/en.ts), the plumbing never shows. */
import { tr } from '../i18n';

const messageOf = (e: unknown): string =>
  typeof e === 'string' ? e : e && typeof e === 'object' && 'message' in e ? String((e as { message: unknown }).message ?? '') : '';
const codeOf = (e: unknown): string =>
  e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code ?? '') : '';

export function isNetworkError(e: unknown): boolean {
  return /failed to fetch|load failed|networkerror|network request failed|fetch failed|err_internet_disconnected|the internet connection appears to be offline/i.test(messageOf(e));
}

type Auth = keyof ReturnType<typeof tr>['errors']['auth'];
type Code = keyof ReturnType<typeof tr>['errors']['code'];
const BY_MESSAGE: [RegExp, Auth][] = [
  [/invalid login credentials/i, 'wrongPassword'],
  // the closed beta: a sign-up the database refused (the server hides why) or a city with no beta code
  [/beta_full/i, 'betaFull'],
  [/database error saving new user|invite_required/i, 'inviteBad'],
  [/user already registered|already been registered/i, 'emailTaken'],
  [/email not confirmed/i, 'confirmEmail'],
  [/rate limit|too many requests/i, 'tooMany'],
  [/jwt expired|invalid jwt|refresh token/i, 'expired'],
  [/row-level security|permission denied/i, 'notYours'],
  [/payload too large|entity too large|exceeded the maximum allowed size/i, 'photoTooBig'],
];
const BY_CODE: Record<string, Code> = {
  '23505': 'duplicate',
  '22001': 'tooLong',
  '23503': 'changedElsewhere',
  '23514': 'notAllowed',
  '22P02': 'notAllowed',
};

/** A sentence the server wrote, in the person's language; one we have no translation for stays as the server wrote it. */
export function serverText(msg: string): string {
  const server = tr().errors.server as Record<string, string>;
  // the demo's own refusals write ’ where the server writes '
  return server[msg] ?? server[msg.replace(/’/g, "'")] ?? msg;
}

export function friendlyError(e: unknown): string {
  const t = tr().errors;
  const msg = messageOf(e).trim();
  if (!msg) return t.generic;
  if (isNetworkError(e)) return t.offline;
  for (const [re, key] of BY_MESSAGE) if (re.test(msg)) return t.auth[key];
  const code = codeOf(e);
  // raised by our own rules (plain refusals or "not allowed"), written for people; real row-security errors were caught above
  if (code === 'P0001' || code === '42501') return serverText(msg);
  if (BY_CODE[code]) return t.code[BY_CODE[code]];
  if (/^[0-9A-Z]{5}$/.test(code) || /^PGRST/.test(code)) return t.generic;
  if (/duplicate key|violates|constraint|relation "|column "|syntax error|function .*does not exist/i.test(msg)) return t.generic;
  return serverText(msg);
}
