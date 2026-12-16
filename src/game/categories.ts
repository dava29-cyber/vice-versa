import type { Category } from './types';
import { tr } from '../i18n';

export interface CategoryMeta {
  id: Category;
  label: string;
  color: string;
  icon: string;
  blurb: string;
}

// Labels and blurbs come from the active language (src/i18n, `cat`), read each time they are used.
const meta = (id: Category, color: string, icon: string): CategoryMeta => ({
  id, color, icon,
  get label() { return tr().cat[id].label; },
  get blurb() { return tr().cat[id].blurb; },
});

export const CATEGORIES: CategoryMeta[] = [
  meta('romance', '#ff7eb6', 'heart'),
  meta('date', '#b99bff', 'wine'),
  meta('adventure', '#ffa26b', 'compass'),
  meta('challenge', '#ffd47a', 'zap'),
  meta('errand', '#6fe3e8', 'bag'),
  meta('heist', '#6ff2b2', 'gem'),
];

export const CAT: Record<Category, CategoryMeta> = Object.fromEntries(
  CATEGORIES.map((c) => [c.id, c]),
) as Record<Category, CategoryMeta>;
