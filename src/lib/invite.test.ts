import { describe, expect, it } from 'vitest';
import { inviteFromSearch, inviteLink, isCoupleCode, isInviteCode, isRecovery, recoveryError, startSteps } from './invite';

describe('invite codes', () => {
  it('reads a code from ?join= or ?invite=, tidied', () => {
    expect(inviteFromSearch('?join=abcd2345')).toBe('ABCD2345');
    expect(inviteFromSearch('?tab=map&invite=%20beta2026%20')).toBe('BETA2026');
    expect(inviteFromSearch('?tab=map')).toBeNull();
  });
  it('ignores anything that is not a code', () => {
    expect(inviteFromSearch('?join=<script>')).toBeNull();
    expect(inviteFromSearch('?join=ab')).toBeNull();
    expect(inviteFromSearch(`?join=${'A'.repeat(40)}`)).toBeNull();
  });
  it('tells a couple code (8 of the server alphabet) from a beta code', () => {
    expect(isCoupleCode('ABCD2345')).toBe(true);
    expect(isCoupleCode('abcd2345')).toBe(true);
    expect(isCoupleCode('ABCD0345')).toBe(false); // 0 is not in the alphabet
    expect(isCoupleCode('FIRST2026')).toBe(false);
  });
  it('requires a valid beta or partner code at sign-up', () => {
    expect(isInviteCode('')).toBe(false);
    expect(isInviteCode('ab#123')).toBe(false);
    expect(isInviteCode('TEST123')).toBe(true);
    expect(isInviteCode('abcd2345')).toBe(true);
  });
  it('builds a link that opens the app with the code', () => {
    expect(inviteLink('https://vv.example', 'abcd2345')).toBe('https://vv.example/?join=ABCD2345');
  });
});

describe('password recovery', () => {
  it('does not treat a rejected reset as a new password session', () => {
    expect(recoveryError('?reset=1', '#error=access_denied&error_code=otp_expired')).toBe(true);
    expect(isRecovery('?reset=1', '#error=access_denied')).toBe(false);
    expect(isRecovery('?reset=1&error_code=otp_expired', '')).toBe(false);
  });
  it('notices the link from the email', () => {
    expect(isRecovery('?reset=1', '')).toBe(true);
    expect(isRecovery('', '#access_token=x&type=recovery')).toBe(true);
    expect(isRecovery('?tab=map', '#access_token=x&type=signup')).toBe(false);
  });
});

describe('first steps', () => {
  it('counts what the two of you have done', () => {
    expect(startSteps({ partner: false, missions: 0, events: 0 })).toEqual({ invite: false, mission: false, plan: false, done: false });
    expect(startSteps({ partner: true, missions: 1, events: 0 })).toEqual({ invite: true, mission: true, plan: false, done: false });
    expect(startSteps({ partner: true, missions: 3, events: 2 }).done).toBe(true);
  });
});
