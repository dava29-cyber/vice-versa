export interface DailyChallenge {
  key: string;
  title: string;
  desc: string;
  xp: number;
  cash: number;
}

const POOL: Omit<DailyChallenge, 'cash'>[] = [
  { key: 'voice-note', title: 'Radio Silence Broken', desc: 'Send a voice note listing 3 things you love about them.', xp: 40 },
  { key: 'selfie', title: 'Crew Photo', desc: 'Take a selfie together (or a long-distance split screen).', xp: 35 },
  { key: 'water', title: 'Hydration Run', desc: 'Drink 8 glasses of water today.', xp: 30 },
  { key: 'compliment', title: 'Public Endorsement', desc: 'Compliment your partner in front of someone else.', xp: 45 },
  { key: 'walk', title: 'Patrol the Block', desc: 'Go on a 15-minute walk together.', xp: 40 },
  { key: 'note', title: 'Dead Drop', desc: 'Hide a handwritten note where they will find it.', xp: 50 },
  { key: 'cook', title: 'Kitchen Job', desc: 'Make them a drink or snack without being asked.', xp: 40 },
  { key: 'phone-free', title: 'Off the Grid', desc: '30 minutes together, both phones face down.', xp: 50 },
  { key: 'song', title: 'Pirate Radio', desc: 'Send them a song that reminds you of them.', xp: 30 },
  { key: 'memory', title: 'Flashback', desc: 'Bring up a favourite memory you share.', xp: 30 },
  { key: 'chore', title: 'Inside Job', desc: 'Secretly do one of their chores.', xp: 50 },
  { key: 'stretch', title: 'Training Montage', desc: '10 minutes of exercise or stretching.', xp: 35 },
  { key: 'plan', title: 'Plan the Score', desc: 'Pick a date for your next adventure together.', xp: 40 },
  { key: 'thanks', title: 'Debt Repaid', desc: 'Thank them for something specific they did this week.', xp: 35 },
  { key: 'hug', title: 'Lockdown', desc: 'One 20-second hug. No letting go early.', xp: 30 },
  { key: 'new-thing', title: 'Uncharted', desc: 'Try one food, place or activity you have never tried.', xp: 55 },
  { key: 'photo-walk', title: 'Location Scout', desc: 'Photograph something beautiful in your city.', xp: 35 },
  { key: 'gif', title: 'Comms Check', desc: 'Make them laugh over text before noon.', xp: 30 },
  { key: 'bed', title: 'Safehouse Prep', desc: 'Make the bed and tidy one room.', xp: 30 },
  { key: 'question', title: 'Interrogation', desc: 'Ask them a question you have never asked before.', xp: 40 },
  { key: 'dance', title: 'Club Night', desc: 'Dance together to one full song.', xp: 45 },
];

function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Three challenges for this player on this day. Same inputs always give the same three. */
export function dailyChallenges(userId: string, day: string): DailyChallenge[] {
  const picked: DailyChallenge[] = [];
  const used = new Set<number>();
  let seed = hash(userId + '|' + day);
  while (picked.length < 3) {
    seed = hash(String(seed));
    const i = seed % POOL.length;
    if (used.has(i)) continue;
    used.add(i);
    picked.push({ ...POOL[i], cash: 50 });
  }
  return picked;
}
