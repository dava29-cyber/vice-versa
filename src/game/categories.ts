import type { Category } from './types';

export interface CategoryMeta {
  id: Category;
  label: string;
  color: string;
  icon: string;
  blurb: string;
}

export const CATEGORIES: CategoryMeta[] = [
  { id: 'romance', label: 'Romance', color: '#ff2e88', icon: 'heart', blurb: 'Sweet gestures & surprises' },
  { id: 'date', label: 'Date', color: '#b45cff', icon: 'wine', blurb: 'Nights out & date ideas' },
  { id: 'adventure', label: 'Adventure', color: '#ff8a3d', icon: 'compass', blurb: 'Spontaneous trips & exploring' },
  { id: 'challenge', label: 'Challenge', color: '#ffd23f', icon: 'zap', blurb: 'Dares, goals & competitions' },
  { id: 'errand', label: 'Errand', color: '#2de2e6', icon: 'bag', blurb: 'Everyday jobs, done in style' },
  { id: 'heist', label: 'Co-op Heist', color: '#3dff9a', icon: 'gem', blurb: 'Big jobs you pull off together' },
];

export const CAT: Record<Category, CategoryMeta> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<Category, CategoryMeta>;
