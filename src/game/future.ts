import { daysBetween, goalView, type GoalView } from './finance';
import { taskState } from './planner';
import type { FutureGoal, Mission, SavingsGoal, Task, World } from './types';

/** Future Together: one goal with its milestones (planner to-dos), its missions and its money. */
export interface FutureView {
  goal: FutureGoal;
  /** to-dos tied to the goal, oldest first */
  milestones: Task[];
  done: number;
  total: number;
  /** missions the milestones turned into, in milestone order */
  missions: Mission[];
  /** the linked shared savings goal, if any */
  money: GoalView | null;
  /** 0..100: the average of the milestone part and the money part */
  pct: number;
  /** days to the target date; negative once it has passed; null without a date */
  daysLeft: number | null;
}

export function futureView(g: FutureGoal, world: World, today: string): FutureView {
  const milestones = world.tasks
    .filter((t) => t.goal_id === g.id && !t.list_id)
    .sort((a, b) => a.created_at.localeCompare(b.created_at));
  const done = milestones.filter((t) => taskState(t, world.missions) === 'done').length;
  const missions = milestones
    .map((t) => (t.mission_id ? world.missions.find((m) => m.id === t.mission_id) : undefined))
    .filter((m): m is Mission => !!m);
  const saving = g.savings_goal_id ? world.goals.find((s) => s.id === g.savings_goal_id) : undefined;
  const money = saving ? goalView(saving, world, today) : null;
  const parts: number[] = [];
  if (milestones.length) parts.push((done / milestones.length) * 100);
  if (money) parts.push(money.pct * 100);
  const pct = g.done_at ? 100 : parts.length ? Math.round(parts.reduce((a, b) => a + b, 0) / parts.length) : 0;
  return {
    goal: g, milestones, done, total: milestones.length, missions, money, pct,
    daysLeft: g.target_day ? daysBetween(today, g.target_day) : null,
  };
}

/** Shared savings goals still free to back a goal together. */
export function unlinkedSavingsGoals(world: World): SavingsGoal[] {
  const used = new Set(world.futures.map((f) => f.savings_goal_id).filter(Boolean));
  return world.goals.filter((s) => s.owner == null && !used.has(s.id));
}

/** Open goals first (nearest date first, undated last), then achieved ones, newest first. */
export function sortFutures(list: FutureGoal[]): FutureGoal[] {
  return [...list].sort((a, b) => {
    if (!!a.done_at !== !!b.done_at) return a.done_at ? 1 : -1;
    if (a.done_at && b.done_at) return b.done_at.localeCompare(a.done_at);
    if (a.target_day !== b.target_day) {
      if (!a.target_day) return 1;
      if (!b.target_day) return -1;
      return a.target_day.localeCompare(b.target_day);
    }
    return a.created_at.localeCompare(b.created_at);
  });
}
