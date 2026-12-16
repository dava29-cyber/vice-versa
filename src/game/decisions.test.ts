import { describe, expect, it } from 'vitest';
import { A, B } from './fixtures';
import { compareOptions, decisionStage, sortDecisions } from './decisions';
import type { Decision, DecisionAnswer, DecisionOption } from './types';

let n = 0;
const dec = (p: Partial<Decision> = {}): Decision => ({
  id: 'd' + ++n, crew_id: 'c1', created_by: A, title: 'Where to live', note: '', due_day: null, answered: [], final_option_id: null,
  final_note: '', decided_at: null, decided_by: null, created_at: '2026-12-01T00:00:00Z', updated_at: '2026-12-01T00:00:00Z', ...p,
});
const opt = (title: string, cost: number | null = null): DecisionOption => ({
  id: 'o' + ++n, crew_id: 'c1', decision_id: 'd', created_by: A, title, note: '', cost, created_at: `2026-12-0${n % 9 + 1}T00:00:00Z`, updated_at: '',
});
const ans = (user_id: string, scores: Record<string, number>, p: Partial<DecisionAnswer> = {}): DecisionAnswer => ({
  id: 'a' + ++n, crew_id: 'c1', decision_id: 'd', user_id, scores, priorities: '', concerns: '', compromise: '', max_cost: null,
  submitted_at: '2026-12-02T00:00:00Z', created_at: '', updated_at: '', ...p,
});

describe('where a decision stands', () => {
  it('goes from open to waiting / your turn, to both in, to decided', () => {
    expect(decisionStage(dec(), A, B)).toBe('open');
    expect(decisionStage(dec({ answered: [A] }), A, B)).toBe('waiting');
    expect(decisionStage(dec({ answered: [B] }), A, B)).toBe('yourTurn');
    expect(decisionStage(dec({ answered: [A, B] }), A, B)).toBe('revealed');
    expect(decisionStage(dec({ answered: [A], decided_at: '2026-12-03T00:00:00Z' }), A, B)).toBe('decided');
  });
  it('never counts as revealed without a partner', () => {
    expect(decisionStage(dec({ answered: [A] }), A, null)).toBe('waiting');
  });
});

describe('comparing the options', () => {
  const bk = opt('Stay in Brooklyn', 3300), qn = opt('Move to Queens', 2600), jc = opt('Jersey City', 2400), up = opt('Upstate');
  const mine = ans(A, { [bk.id]: 5, [qn.id]: 4, [jc.id]: 1, [up.id]: 2 }, { max_cost: 3500 });
  const theirs = ans(B, { [bk.id]: 2, [qn.id]: 5, [jc.id]: 4 }, { max_cost: 3000 });
  const rows = compareOptions([bk, qn, jc, up], mine, theirs);

  it('puts what you both like most first, then the cheaper of equals', () => {
    expect(rows.map((r) => r.option.title)).toEqual(['Move to Queens', 'Stay in Brooklyn', 'Jersey City', 'Upstate']);
    expect(rows[0]).toMatchObject({ mine: 4, theirs: 5, total: 9, together: true, apart: false });
  });
  it('flags where you see it differently, a “not for me”, and what is over someone’s budget', () => {
    const by = Object.fromEntries(rows.map((r) => [r.option.title, r]));
    expect(by['Stay in Brooklyn']).toMatchObject({ apart: true, together: false, over: ['partner'] });
    expect(by['Jersey City']).toMatchObject({ apart: true, notFor: ['me'] });
    expect(by['Upstate']).toMatchObject({ mine: 2, theirs: null, total: null, over: [] });
  });
  it('shows only your own scores before both are in', () => {
    const solo = compareOptions([bk, qn], mine, undefined);
    expect(solo.map((r) => [r.mine, r.theirs, r.total])).toEqual([[5, null, null], [4, null, null]]);
  });
});

describe('the list of decisions', () => {
  it('shows open ones first (soonest date first), then decided ones, newest first', () => {
    const list = sortDecisions([
      dec({ title: 'Old call', decided_at: '2026-11-01T00:00:00Z' }),
      dec({ title: 'No date' }),
      dec({ title: 'Soon', due_day: '2026-12-20' }),
      dec({ title: 'New call', decided_at: '2026-12-10T00:00:00Z' }),
      dec({ title: 'Later', due_day: '2027-02-01' }),
    ]);
    expect(list.map((d) => d.title)).toEqual(['Soon', 'Later', 'No date', 'New call', 'Old call']);
  });
});
