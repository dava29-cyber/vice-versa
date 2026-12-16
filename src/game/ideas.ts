import type { Category } from './types';
import { tr, type Dict } from '../i18n';

export interface MissionIdea {
  category: Category;
  title: string;
  briefing: string;
  objectives: string[];
  difficulty: number;
  reward?: string;
}

// The words (title, briefing, objectives, reward) live in the dictionaries (`ideas`), by key: an idea is
// offered in the sender's language, and once sent it is the couple's own text.
const IDEA_DEFS: { key: keyof Dict['ideas']; category: Category; difficulty: number }[] = [
  { key: 'ferry', category: 'date', difficulty: 2 },
  { key: 'bridge', category: 'adventure', difficulty: 4 },
  { key: 'pizza', category: 'date', difficulty: 3 },
  { key: 'coney', category: 'adventure', difficulty: 3 },
  { key: 'picnic', category: 'romance', difficulty: 3 },
  { key: 'bodega', category: 'errand', difficulty: 1 },
  { key: 'boroughs', category: 'challenge', difficulty: 5 },
  { key: 'smorgasburg', category: 'heist', difficulty: 4 },
  { key: 'supply', category: 'errand', difficulty: 2 },
  { key: 'car', category: 'errand', difficulty: 2 },
  { key: 'paper', category: 'errand', difficulty: 1 },
  { key: 'laundry', category: 'errand', difficulty: 2 },
  { key: 'plants', category: 'errand', difficulty: 1 },
  { key: 'letter', category: 'romance', difficulty: 3 },
  { key: 'breakfast', category: 'romance', difficulty: 3 },
  { key: 'flowers', category: 'romance', difficulty: 2 },
  { key: 'spa', category: 'romance', difficulty: 3 },
  { key: 'playlist', category: 'romance', difficulty: 2 },
  { key: 'memory', category: 'romance', difficulty: 3 },
  { key: 'rooftop', category: 'date', difficulty: 3 },
  { key: 'blind', category: 'date', difficulty: 3 },
  { key: 'arcade', category: 'date', difficulty: 2 },
  { key: 'drivein', category: 'date', difficulty: 2 },
  { key: 'cookoff', category: 'date', difficulty: 3 },
  { key: 'market', category: 'date', difficulty: 3 },
  { key: 'coast', category: 'adventure', difficulty: 3 },
  { key: 'sunrise', category: 'adventure', difficulty: 4 },
  { key: 'random', category: 'adventure', difficulty: 3 },
  { key: 'trail', category: 'adventure', difficulty: 4 },
  { key: 'tourist', category: 'adventure', difficulty: 2 },
  { key: 'chef', category: 'challenge', difficulty: 4 },
  { key: 'nophone', category: 'challenge', difficulty: 3 },
  { key: 'steps', category: 'challenge', difficulty: 2 },
  { key: 'skill', category: 'challenge', difficulty: 4 },
  { key: 'plunge', category: 'challenge', difficulty: 2 },
  { key: 'bigscore', category: 'heist', difficulty: 5 },
  { key: 'makeover', category: 'heist', difficulty: 4 },
  { key: 'vault', category: 'heist', difficulty: 4 },
  { key: 'bucket', category: 'heist', difficulty: 5 },
];

const idea = (d: (typeof IDEA_DEFS)[number]): MissionIdea => ({ category: d.category, difficulty: d.difficulty, ...(tr().ideas[d.key] as Omit<MissionIdea, 'category' | 'difficulty'>) });
export const ideaCount = IDEA_DEFS.length;

export function randomIdea(category?: Category, rnd: () => number = Math.random): MissionIdea {
  const pool = category ? IDEA_DEFS.filter((i) => i.category === category) : IDEA_DEFS;
  return idea(pool[Math.floor(rnd() * pool.length)]);
}
