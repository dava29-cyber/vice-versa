// judge() writes its notes in English, and a note travels to the other phone inside the move as it was written
// (old games keep theirs too). Each phone shows them in its own language: this reads one English note back.
import { fill, tr } from '../i18n';
import { POCKET_NAMES } from './pool';

export function poolNote(note: string): string {
  const t = tr().arcade.pool;
  const pocket = (en: string) => t.pockets[POCKET_NAMES.indexOf(en)] ?? en;
  const group = (en: string) => (en === 'solids' || en === 'stripes' ? t.groups[en] : en);
  const FIXED: Record<string, string> = {
    'Scratch': t.scratch, 'Missed every ball': t.missedAll, 'Hit the 8 first on an open table': t.eightFirstOpen, 'Hit the 8 first': t.eightFirst,
    'No ball reached a cushion': t.noCushion, '8 down too early': t.eightEarly, '8 down without a call': t.eightNoCall,
    'Solids claimed': t.solidsClaimed, 'Stripes claimed': t.stripesClaimed, 'Break': t.breakOnly, 'No ball down': t.noneDown,
  };
  if (FIXED[note]) return FIXED[note];
  let m: RegExpMatchArray | null;
  if ((m = note.match(/^Hit (solids|stripes) first$/))) return fill(t.hitOtherFirst, { group: group(m[1]) });
  if ((m = note.match(/^8 down on a foul \((.+)\)$/))) {
    const foul = poolNote(m[1].charAt(0).toUpperCase() + m[1].slice(1));
    return fill(t.eightOnFoul, { foul: foul.charAt(0).toLocaleLowerCase() + foul.slice(1) });
  }
  if ((m = note.match(/^8 in the (.+) pocket, not the one called$/))) return fill(t.eightWrong, { pocket: pocket(m[1]) });
  if ((m = note.match(/^8 in the (.+) pocket$/))) return fill(t.eightIn, { pocket: pocket(m[1]) });
  if ((m = note.match(/^Break: (\d+) down$/))) return fill(t.breakN, { n: m[1] });
  if ((m = note.match(/^(\d+) down$/))) return fill(t.nDown, { n: m[1] });
  return note;
}

/** "the top left pocket" in the active language. */
export const pocketName = (i: number) => tr().arcade.pool.pockets[i] ?? POCKET_NAMES[i];
