import type { Category } from './types';

export interface CategoryMeta {
  id: Category;
  label: string;
  color: string;
  icon: string;
  blurb: string;
}

export const CATEGORIES: CategoryMeta[] = [
  { id: 'romance', label: 'Romance', color: '#ff7eb6', icon: 'heart', blurb: 'Sweet gestures & surprises' },
  { id: 'date', label: 'Date', color: '#b99bff', icon: 'wine', blurb: 'Nights out & date ideas' },
  { id: 'adventure', label: 'Adventure', color: '#ffa26b', icon: 'compass', blurb: 'Spontaneous trips & exploring' },
  { id: 'challenge', label: 'Challenge', color: '#ffd47a', icon: 'zap', blurb: 'Dares, goals & competitions' },
  { id: 'errand', label: 'Errand', color: '#6fe3e8', icon: 'bag', blurb: 'Everyday jobs, done in style' },
  { id: 'heist', label: 'Co-op Heist', color: '#6ff2b2', icon: 'gem', blurb: 'Big jobs you pull off together' },
];

export const CAT: Record<Category, CategoryMeta> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<Category, CategoryMeta>;
