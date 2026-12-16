// Dev-only pseudo-language (?lang=xx): each string becomes ⟦…⟧ and ~35% longer, placeholders kept.
// Any visible text without ⟦ is either user content or a string someone forgot to translate.
import type { Dict } from './en';

const stretch = (s: string) => {
  const pad = '·'.repeat(Math.max(1, Math.round(s.replace(/\{\w+\}/g, '').length * 0.35)));
  return `⟦${s}${pad}⟧`;
};
function walk(v: unknown): unknown {
  if (typeof v === 'string') return stretch(v);
  if (Array.isArray(v)) return v.map(walk);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
  return v;
}
export const pseudo = (en: Dict): Dict => walk(en) as Dict;
