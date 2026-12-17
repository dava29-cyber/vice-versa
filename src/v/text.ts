// V's text, split into plain parts and links. Only http(s) becomes a link; trailing punctuation stays text.
export interface TextPart { text: string; href?: string }

const URL_RE = /https?:\/\/[^\s<>"'«»]+/g;

export function linkParts(s: string): TextPart[] {
  const out: TextPart[] = [];
  let last = 0;
  for (const m of s.matchAll(URL_RE)) {
    const url = m[0].replace(/[.,;:!?)\]]+$/, '');
    const at = m.index ?? 0;
    if (at > last) out.push({ text: s.slice(last, at) });
    out.push({ text: url, href: url });
    last = at + url.length;
  }
  if (last < s.length) out.push({ text: s.slice(last) });
  // merge neighbouring plain parts
  return out.reduce<TextPart[]>((acc, p) => {
    const prev = acc[acc.length - 1];
    if (prev && !prev.href && !p.href) prev.text += p.text; else acc.push({ ...p });
    return acc;
  }, []);
}
