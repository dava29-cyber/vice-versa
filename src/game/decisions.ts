import type { Decision, DecisionAnswer, DecisionOption } from './types';

/**
 * Where a decision stands for you:
 * open (nobody has answered, or only you started a draft), waiting (you answered, your partner hasn't),
 * yourTurn (your partner answered, you haven't), revealed (both in: both see both), decided.
 */
export type DecisionStage = 'open' | 'waiting' | 'yourTurn' | 'revealed' | 'decided';

export function decisionStage(d: Decision, uid: string, partnerId: string | null): DecisionStage {
  if (d.decided_at) return 'decided';
  const me = d.answered.includes(uid), them = !!partnerId && d.answered.includes(partnerId);
  if (me && them) return 'revealed';
  if (me) return 'waiting';
  if (them) return 'yourTurn';
  return 'open';
}

type Who = 'me' | 'partner';
export interface OptionRow {
  option: DecisionOption;
  mine: number | null;
  theirs: number | null;
  /** both scores added up, once both are known */
  total: number | null;
  /** you both like it (4 or 5) */
  together: boolean;
  /** two points or more apart */
  apart: boolean;
  /** who gave it a 1 */
  notFor: Who[];
  /** whose “most I'd spend” it goes over */
  over: Who[];
}

const score = (a: DecisionAnswer | undefined, id: string): number | null => {
  const v = a?.scores[id];
  return typeof v === 'number' && v >= 1 && v <= 5 ? v : null;
};

/** The options side by side. Pass `theirs` only once it is visible (both in). Most liked together first. */
export function compareOptions(options: DecisionOption[], mine: DecisionAnswer | undefined, theirs: DecisionAnswer | undefined): OptionRow[] {
  const rows = options.map((option): OptionRow => {
    const m = score(mine, option.id), t = score(theirs, option.id);
    const who = (a: DecisionAnswer | undefined, w: Who, test: (a: DecisionAnswer) => boolean): Who[] => (a && test(a) ? [w] : []);
    const overFor = (a: DecisionAnswer) => option.cost != null && a.max_cost != null && Number(option.cost) > Number(a.max_cost);
    return {
      option, mine: m, theirs: t, total: m != null && t != null ? m + t : null,
      together: m != null && t != null && m >= 4 && t >= 4,
      apart: m != null && t != null && Math.abs(m - t) >= 2,
      notFor: [...(m === 1 ? ['me' as const] : []), ...(t === 1 ? ['partner' as const] : [])],
      over: [...who(mine, 'me', overFor), ...who(theirs, 'partner', overFor)],
    };
  });
  const key = (r: OptionRow) => r.total ?? (r.mine ?? 0) - 100;
  return rows.sort((a, b) => key(b) - key(a)
    || (a.option.cost ?? Infinity) - (b.option.cost ?? Infinity)
    || a.option.created_at.localeCompare(b.option.created_at));
}

/** Open decisions first (soonest date first, undated after), then decided ones, newest first. */
export function sortDecisions(list: Decision[]): Decision[] {
  return [...list].sort((a, b) => {
    if (!!a.decided_at !== !!b.decided_at) return a.decided_at ? 1 : -1;
    if (a.decided_at && b.decided_at) return b.decided_at.localeCompare(a.decided_at);
    if (a.due_day !== b.due_day) {
      if (!a.due_day) return 1;
      if (!b.due_day) return -1;
      return a.due_day.localeCompare(b.due_day);
    }
    return b.updated_at.localeCompare(a.updated_at);
  });
}

/** Decisions waiting on you: nobody has answered yet, or your partner has and you haven't. */
export function waitingOnMe(list: Decision[], uid: string, partnerId: string | null): number {
  return list.filter((d) => { const s = decisionStage(d, uid, partnerId); return s === 'open' || s === 'yourTurn'; }).length;
}
