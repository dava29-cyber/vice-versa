import type { MemoryKind } from '../game/types';
import type { MemorySource } from '../game/memories';

/** Icons of the memory kinds and of the timeline's sources (names from components/Icon.tsx). */
export const MEMORY_ICON: Record<MemoryKind, string> = {
  date: 'heart', trip: 'plane', milestone: 'star', home: 'home', fun: 'sparkles', other: 'camera',
};
export const SOURCE_ICON: Partial<Record<MemorySource, string>> = {
  daily: 'calendar', future: 'compass', savings: 'cash', decision: 'scale', missions: 'trophy', anniversary: 'heart', days: 'flame', together: 'heart',
};
