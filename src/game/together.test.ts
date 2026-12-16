import { describe, expect, it } from 'vitest';
import { A, B, mkWorld } from './fixtures';
import { togetherFor } from './achievements';
import { canBuy, itemByKey, needLabel, unlockStatus } from './room';
import type { Decision, FutureGoal, Memory } from './types';

const goal = (id: string, done_at: string | null): FutureGoal => ({
  id, crew_id: 'c', created_by: A, title: id, note: '', icon: 'star', target_day: null, savings_goal_id: null,
  done_at, created_at: '', updated_at: '',
});
const decision = (id: string, decided_at: string | null): Decision => ({
  id, crew_id: 'c', created_by: A, title: id, note: '', due_day: null, answered: decided_at ? [A, B] : [A],
  final_option_id: null, final_note: '', decided_at, decided_by: decided_at ? B : null, created_at: '', updated_at: '',
});
const memory = (id: string, by = A): Memory => ({
  id, crew_id: 'c', created_by: by, title: id, note: '', day: '2026-07-04', end_day: null, kind: 'fun', photos: [],
  place_name: '', lat: null, lng: null, created_at: '', updated_at: '',
});
const byId = (w: ReturnType<typeof mkWorld>) => Object.fromEntries(togetherFor(w).map((a) => [a.id, a]));

describe('couple achievements', () => {
  it('start locked with nothing done', () => {
    const a = byId(mkWorld());
    expect(Object.keys(a)).toEqual(['dream', 'agreed', 'scrapbook']);
    for (const x of Object.values(a)) { expect(x.unlocked).toBe(false); expect(x.progress).toBe(0); }
  });

  it('count only reached goals, made decisions and hand-made memories, by either of you', () => {
    const w = mkWorld({
      futures: [goal('g1', null), goal('g2', '2026-12-01T00:00:00Z')],
      decisions: [decision('d1', '2026-12-01T00:00:00Z'), decision('d2', null), decision('d3', '2026-12-02T00:00:00Z')],
      memories: Array.from({ length: 9 }, (_, i) => memory('m' + i, i % 2 ? A : B)),
    });
    const a = byId(w);
    expect(a.dream).toMatchObject({ unlocked: true, progress: 1, target: 1 });
    expect(a.agreed).toMatchObject({ unlocked: false, progress: 2, target: 3 });
    expect(a.scrapbook).toMatchObject({ unlocked: false, progress: 9, target: 10 });
    w.memories.push(memory('m10'));
    w.decisions.push(decision('d4', '2026-12-03T00:00:00Z'));
    expect(byId(w).scrapbook.unlocked).toBe(true);
    expect(byId(w).agreed.unlocked).toBe(true);
  });

  it('progress never runs past the target', () => {
    const w = mkWorld({ futures: [goal('a', 'x'), goal('b', 'y'), goal('c', 'z')] });
    expect(byId(w).dream.progress).toBe(1);
  });
});

describe('safehouse items for shared goals', () => {
  it('open with the couple achievement, for both of you', () => {
    const item = itemByKey('vision_board')!;
    expect(item.need).toEqual({ together: 'dream' });
    expect(unlockStatus(item, mkWorld()).open).toBe(false);
    expect(unlockStatus(item, mkWorld()).reason).toBe(needLabel({ together: 'dream' }));
    const w = mkWorld({ futures: [goal('g', '2026-12-01T00:00:00Z')] });
    expect(unlockStatus(item, w).open).toBe(true);
    expect(itemByKey('table_chess')!.need).toEqual({ together: 'agreed' });
    expect(itemByKey('album_shelf')!.need).toEqual({ together: 'scrapbook' });
  });

  it('still cost mission cash', () => {
    const w = mkWorld({ futures: [goal('g', '2026-12-01T00:00:00Z')] });
    expect(canBuy(itemByKey('vision_board')!, w, A).ok).toBe(false);
  });

  it('name the shared goal when locked', () => {
    expect(needLabel({ together: 'scrapbook' })).toMatch(/Scrapbook/);
  });
});
