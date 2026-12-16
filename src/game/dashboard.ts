/** The top of the Phone screen: what needs me, today, what's next, and how we're doing. Computed, nothing stored. */
import { itemsOn, nextUp, type CalItem } from './calendar';
import { dailyChallenges } from './daily';
import { waitingOnMe } from './decisions';
import { openDues, addDays } from './finance';
import { futureView } from './future';
import { approverOf, participantsOf } from './missionFlow';
import { todoGroups } from './planner';
import { playerIds } from './stats';
import { waitingGames } from '../arcade/news';
import type { FutureGoal, World } from './types';

export type NeedKind = 'invites' | 'offered' | 'review' | 'decide' | 'tasks' | 'bills' | 'arcade';
export interface Need { kind: NeedKind; n: number; late: boolean }

export interface TodayPlan {
  needs: Need[];
  /** today's events, mission deadlines and the anniversary (to-dos and bills are in `needs`) */
  today: CalItem[];
  dailies: { done: number; total: number };
  /** the next event or anniversary after today, within 30 days */
  soon: { day: string; item: CalItem } | null;
  /** the open Future Together goal with the nearest date */
  future: { goal: FutureGoal; pct: number } | null;
}

export function todayPlan(world: World, uid: string, today: string): TodayPlan {
  const ids = playerIds(world);
  const partner = ids.find((id) => id !== uid) ?? null;
  const needs: Need[] = [];
  const add = (kind: NeedKind, n: number, late = false) => { if (n > 0) needs.push({ kind, n, late }); };

  add('invites', world.events.filter((e) => e.invitee === uid && e.invite === 'pending' && (e.yearly || e.day >= today)).length);
  add('offered', world.missions.filter((m) => m.status === 'offered' && m.created_by !== uid && participantsOf(m, ids).includes(uid)).length);
  add('review', world.missions.filter((m) => m.status === 'review' && approverOf(m, ids) === uid).length);
  add('decide', waitingOnMe((world.decisions ?? []).filter((d) => !d.decided_at), uid, partner));

  const g = todoGroups(world, today, 'all', uid);
  const mine = (t: { assignee: string | null }) => t.assignee == null || t.assignee === uid;
  const late = g.late.filter(mine).length;
  add('tasks', late + g.today.filter(mine).length, late > 0);

  const dues = openDues(world.recurring ?? [], today, 0).filter((d) => d.recurring.owner == null || d.recurring.owner === uid);
  add('bills', dues.length, dues.some((d) => d.late));

  add('arcade', waitingGames(world.games ?? [], uid).length);

  const todayItems = itemsOn(world, today).filter((i) => i.kind === 'event' || i.kind === 'mission' || i.kind === 'anniversary');
  const done = world.dailies.filter((d) => d.user_id === uid && d.day === today).length;

  const open = (world.futures ?? []).filter((f) => !f.done_at)
    .sort((a, b) => (a.target_day ?? '9999').localeCompare(b.target_day ?? '9999') || b.created_at.localeCompare(a.created_at));
  const goal = open[0];

  return {
    needs,
    today: todayItems,
    dailies: { done, total: dailyChallenges(uid, today).length },
    soon: nextUp(world, addDays(today, 1), 29),
    future: goal ? { goal, pct: futureView(goal, world, today).pct } : null,
  };
}
