// V at the arcade: playing against you, and a word from the side when you play each other.
export const vgameEn = {
  playV: 'Play with V',
  playVHint: 'V plays on your phone: any time, nothing to wait for.',
  vs: 'You vs V',
  thinking: 'V is thinking…',
  aiming: 'V is lining up…',
  newGame: 'New game',
  quiet: 'Quiet, V',
  talk: 'Let V talk',
  english: { left: 'Left spin', right: 'Right spin' },
  lines: {
    start: { skyline: ['You lay the first floor. I’ll take the next.'], sea: ['Hide them well. I always find them.', 'Five ships each. May the better admiral win.', 'I’ve already picked my first square. Your move.'], pool: ['Rack’s ready. You break, I’ll watch.', 'Chalk up. I don’t go easy.', 'Your break. Make it loud.'] },
    v: {
      hit: ['Got something.', 'Ha, metal.', 'There you are.'],
      sank: ['Down goes your {ship}.', 'One less boat for you.', 'Glub glub, {ship}.'],
      miss: ['Just water. Your turn.', 'Missed. Don’t get comfortable.', 'Splash. Go on.'],
      pot: ['In.', 'Clean.', 'That one was easy.'],
      foul: ['Oops. Ball in hand, enjoy it.', 'My bad. Your table.', 'That wasn’t the plan.'],
      break: ['Boom. Let’s see what falls.', 'That’s how you open a rack.'],
      win: ['Good game. Rematch?', 'I win this one. Don’t take it personally.', 'Victory looks good on me.'],
    },
    you: {
      hit: ['Lucky.', 'Okay, okay.', 'Hm. Keep going, then.'],
      sank: ['My {ship}! Rude.', 'You found the {ship}. Respect.', 'Fine, that one was too obvious.'],
      miss: ['Water. My turn.', 'Close. Not close enough.', 'The fish thank you.'],
      pot: ['Nice shot.', 'Smooth.', 'Okay, show-off.'],
      foul: ['Foul. Ball in hand for me.', 'Thank you very much.', 'I’ll take that.'],
      break: ['Big break.', 'Loud. I like it.'],
      win: ['You got me. Well played.', 'Fine, you win. This time.', 'Gg. I want a rematch.'],
    },
    partner: {
      sank: ['{name} just sank your {ship}. Ouch.', '{name} is on fire.'],
      foul: ['{name} fouled. Ball in hand, use it.', 'That’s a gift from {name}.'],
      pot: ['{name} is running the table.', 'Watch out, {name} is in form.'],
      win: ['{name} takes it. Rematch?', 'Round to {name}. Want revenge?'],
      lose: ['You win! {name} owes you something.', 'Winner! Make {name} pay up.'],
    },
  },
};
export type VGameDict = typeof vgameEn;
