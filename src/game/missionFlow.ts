import type { Mission } from './types';
import { tr } from '../i18n';

export type MissionAction = 'accept' | 'decline' | 'complete' | 'approve' | 'reject' | 'cancel';

export const isCoop = (m: Pick<Mission, 'assignee'>) => m.assignee === null;

/** Players who perform the mission. */
export function participantsOf(m: Mission, playerIds: string[]): string[] {
  return isCoop(m) ? playerIds : [m.assignee as string];
}

/** Players who earn the mission's XP and cash when it is completed. */
export const recipientsOf = participantsOf;

/** Who signs off a submitted mission: the creator, or in co-op the player who did not submit. */
export function approverOf(m: Mission, playerIds: string[]): string {
  if (!isCoop(m)) return m.created_by;
  return playerIds.find((p) => p !== m.submitted_by) ?? m.created_by;
}

/** True when the secret details are still hidden from `me`. Only the server reveals them (it sets unlocked_at). */
export function isLocked(m: Mission, me: string, _now?: number): boolean {
  return m.is_secret && !m.unlocked_at && m.created_by !== me;
}

/** A secret whose reveal time has passed but that the server has not revealed yet: ask it to. */
export function dueForReveal(m: Mission, me: string, playerIds: string[], now: number): boolean {
  return isLocked(m, me) && ['active', 'review'].includes(m.status) && participantsOf(m, playerIds).includes(me)
    && !!m.unlock_at && Date.parse(m.unlock_at) <= now;
}

export function allowedActions(
  m: Mission,
  me: string,
  playerIds: string[],
  now: number,
): MissionAction[] {
  const out: MissionAction[] = [];
  const creator = m.created_by === me;
  const participant = participantsOf(m, playerIds).includes(me);
  switch (m.status) {
    case 'offered':
      if (!creator && participant) out.push('accept', 'decline');
      if (creator) out.push('cancel');
      break;
    case 'active':
      if (participant && !isLocked(m, me, now)) out.push('complete');
      if (creator) out.push('cancel');
      break;
    case 'review':
      if (approverOf(m, playerIds) === me) out.push('approve', 'reject');
      break;
  }
  return out;
}

export interface ActionExtra {
  proofPath?: string | null;
  note?: string;
}

export function applyAction(
  m: Mission,
  action: MissionAction,
  me: string,
  now: number,
  extra: ActionExtra = {},
): Partial<Mission> {
  const ts = new Date(now).toISOString();
  switch (action) {
    case 'accept':
      // (a secret with no place and no reveal time is revealed by the server on accept)
      return { status: 'active', accepted_at: ts };
    case 'decline':
      return { status: 'declined' };
    case 'cancel':
      return { status: 'cancelled' };
    case 'complete': {
      if (m.requires_proof && !extra.proofPath) throw new Error('This mission needs photo proof.');
      const base: Partial<Mission> = {
        submitted_by: me,
        submitted_at: ts,
        proof_path: extra.proofPath ?? null,
        proof_note: extra.note ?? '',
      };
      if (m.requires_proof) return { ...base, status: 'review' };
      return { ...base, status: 'completed', completed_at: ts };
    }
    case 'approve':
      return { status: 'completed', completed_at: ts };
    case 'reject':
      return { status: 'active', submitted_by: null, submitted_at: null, proof_note: extra.note ?? '' };
  }
}

/** Missions whose deadline passed before they were finished. */
export function sweepExpired(
  missions: Mission[],
  now: number,
): { id: string; patch: Partial<Mission> }[] {
  return missions
    .filter(
      (m) =>
        (m.status === 'offered' || m.status === 'active') &&
        m.deadline != null &&
        Date.parse(m.deadline) < now,
    )
    .map((m) => ({ id: m.id, patch: { status: 'failed' as const } }));
}

/** Quick answers when sending proof back, in the active language. */
export const rejectReasons = (): string[] => [...tr().mission.rejectReasons];

/** Why the proof was sent back, while the mission is waiting for another try; otherwise null. */
export function sentBackReason(m: Mission): string | null {
  return m.status === 'active' && m.submitted_by == null && m.proof_note ? m.proof_note : null;
}
