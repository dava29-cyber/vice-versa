import type { Category } from './types';

export interface MissionIdea {
  category: Category;
  title: string;
  briefing: string;
  objectives: string[];
  difficulty: number;
  reward?: string;
}

export const IDEAS: MissionIdea[] = [
  // New York specials
  { category: 'date', title: 'Ferry at Golden Hour', briefing: 'Staten Island Ferry at sunset. Free ride, best view of the skyline and the Statue. Snacks on board.', objectives: ['Get to Whitehall Terminal', 'Catch the sunset ferry', 'Photo with the skyline'], difficulty: 2 },
  { category: 'adventure', title: 'Bridge at Dawn', briefing: 'Walk the Brooklyn Bridge before the crowds. Coffee in hand, Manhattan waking up.', objectives: ['Alarm before sunrise', 'Cross the bridge', 'Breakfast in DUMBO'], difficulty: 4 },
  { category: 'date', title: 'Pizza Crawl', briefing: 'Three slices, three neighborhoods, one winner. Rate every slice out of 10.', objectives: ['Slice #1', 'Slice #2', 'Slice #3', 'Crown the champion'], difficulty: 3, reward: 'Loser buys the next pie' },
  { category: 'adventure', title: 'Coney Island Run', briefing: 'Boardwalk, the Wonder Wheel and a Nathan’s hot dog. Ocean air mandatory.', objectives: ['Ride the Q to the end', 'Wonder Wheel', 'Hot dog on the boardwalk'], difficulty: 3 },
  { category: 'romance', title: 'Central Park Picnic', briefing: 'Blanket, playlist, snacks from the good deli. Find our spot on the Great Lawn or Sheep Meadow.', objectives: ['Pack the picnic', 'Claim a spot', 'Phones away for an hour'], difficulty: 3 },
  { category: 'errand', title: 'Bodega Run', briefing: 'Mission critical: the essentials from the corner bodega. Say hi to the cat.', objectives: ['Get the list', 'Bodega run', 'Pet the bodega cat'], difficulty: 1 },
  { category: 'challenge', title: 'Five Borough Challenge', briefing: 'Set foot in all five boroughs in one day. Photo proof in each.', objectives: ['Manhattan', 'Brooklyn', 'Queens', 'The Bronx', 'Staten Island'], difficulty: 5 },
  { category: 'heist', title: 'Smorgasburg Sweep', briefing: 'Hit Smorgasburg together with a strict budget. Each of us picks three stalls.', objectives: ['Agree the budget', 'Your 3 picks', 'My 3 picks', 'Rank the top dish'], difficulty: 4 },
  // errands
  { category: 'errand', title: 'Supply Drop', briefing: 'The safehouse is running dry. Restock the essentials before the crew notices.', objectives: ['Get the shopping list', 'Hit the store', 'Unload everything at home'], difficulty: 2 },
  { category: 'errand', title: 'Clean Getaway', briefing: 'The car has seen things. Make it showroom-ready.', objectives: ['Clear out the trash', 'Car wash', 'Vacuum the interior'], difficulty: 2 },
  { category: 'errand', title: 'Paper Trail', briefing: 'An overdue errand has been haunting us. Make it disappear.', objectives: ['Make the call / send the email', 'Get confirmation'], difficulty: 1 },
  { category: 'errand', title: 'Laundry Heist', briefing: 'Mountain of laundry spotted. Wash, dry, fold. No witnesses.', objectives: ['Wash', 'Dry', 'Fold and put away'], difficulty: 2 },
  { category: 'errand', title: 'Green Thumb', briefing: 'The plants are filing complaints. Water them all and buy one new recruit.', objectives: ['Water every plant', 'Adopt a new plant'], difficulty: 1 },
  // romance
  { category: 'romance', title: 'The Love Letter', briefing: 'Handwritten. At least one page. Delivered in person, read in front of me.', objectives: ['Write the letter', 'Deliver it', 'Watch me read it'], difficulty: 3, reward: 'A kiss you will never forget' },
  { category: 'romance', title: 'Breakfast Ambush', briefing: 'Strike at dawn. Breakfast in bed, before I wake up.', objectives: ['Wake up first', 'Make breakfast', 'Serve it in bed'], difficulty: 3 },
  { category: 'romance', title: 'Flower Run', briefing: 'Acquire flowers. Not from a gas station. Deliver with a straight face.', objectives: ['Find a florist', 'Pick the bouquet', 'Surprise delivery'], difficulty: 2 },
  { category: 'romance', title: 'Spa Night', briefing: 'Turn the bathroom into a five-star spa. Candles mandatory.', objectives: ['Set the mood', 'Run the bath', 'Massage: 15 minutes minimum'], difficulty: 3 },
  { category: 'romance', title: 'Playlist Drop', briefing: 'Build a playlist of 12 songs that tell our story. Track order matters.', objectives: ['Pick 12 songs', 'Name it', 'Play it on our next drive'], difficulty: 2 },
  { category: 'romance', title: 'Memory Lane', briefing: 'Recreate the photo from our first date. Same pose. Same energy.', objectives: ['Find the original photo', 'Go to the spot', 'Recreate it'], difficulty: 3 },
  // dates
  { category: 'date', title: 'Rooftop Rendezvous', briefing: 'Find the best skyline view in the city and take me there at sunset.', objectives: ['Scout the location', 'Arrive before sunset', 'Drinks with a view'], difficulty: 3 },
  { category: 'date', title: 'Blind Booking', briefing: 'Book a restaurant neither of us has tried. Tell me nothing except the dress code.', objectives: ['Find the place', 'Make the reservation', 'Reveal only the dress code'], difficulty: 3 },
  { category: 'date', title: 'Arcade Showdown', briefing: 'Arcade. Best of five games. Loser buys dessert.', objectives: ['Find an arcade', 'Play 5 games', 'Collect your dessert'], difficulty: 2, reward: 'Loser buys dessert' },
  { category: 'date', title: 'Drive-In Night', briefing: 'Movie night under the stars, car or blanket. Snacks are part of the job.', objectives: ['Pick the film', 'Stock the snacks', 'Find the spot'], difficulty: 2 },
  { category: 'date', title: 'Cook-Off', briefing: 'We each cook one dish blind from the same 3 ingredients. Judge each other honestly.', objectives: ['Pick 3 ingredients', 'Cook', 'Score each other'], difficulty: 3 },
  { category: 'date', title: 'Night Market', briefing: 'Find a market, festival or pop-up and try three foods you can not pronounce.', objectives: ['Find the event', 'Try 3 new foods', 'Pick a winner'], difficulty: 3 },
  // adventure
  { category: 'adventure', title: 'Coastline Run', briefing: 'Get us to the water. Beach, lake, river, harbour. Feet must touch it.', objectives: ['Pick the spot', 'Get there', 'Feet in the water'], difficulty: 3 },
  { category: 'adventure', title: 'Sunrise Mission', briefing: 'Wake up before the sun and watch it rise from somewhere high.', objectives: ['Set the alarm', 'Get to a high point', 'Watch the sunrise'], difficulty: 4 },
  { category: 'adventure', title: 'Random Exit', briefing: 'Drive or ride for 30 minutes in a random direction. Explore whatever you find.', objectives: ['Flip a coin for direction', 'Travel 30 minutes', 'Find one cool thing'], difficulty: 3 },
  { category: 'adventure', title: 'Trail Blazer', briefing: 'Find a hiking trail we have never done and finish it together.', objectives: ['Pick the trail', 'Pack supplies', 'Reach the end'], difficulty: 4 },
  { category: 'adventure', title: 'Tourist for a Day', briefing: 'Visit a landmark in our own city that we have always ignored.', objectives: ['Pick the landmark', 'Go', 'Take the cheesy tourist photo'], difficulty: 2 },
  // challenges
  { category: 'challenge', title: 'Five-Star Chef', briefing: 'Cook a three-course dinner from scratch. No takeout, no shortcuts.', objectives: ['Starter', 'Main', 'Dessert'], difficulty: 4 },
  { category: 'challenge', title: 'No-Phone Gauntlet', briefing: 'Phone locked away from 6pm until bedtime. One slip and the mission fails.', objectives: ['Hand over the phone', 'Survive the evening'], difficulty: 3 },
  { category: 'challenge', title: '10K Steps', briefing: 'Hit 10,000 steps before midnight. Screenshot as proof.', objectives: ['Walk it', 'Screenshot the count'], difficulty: 2 },
  { category: 'challenge', title: 'Learn the Move', briefing: 'Learn a dance, magic trick or song on an instrument and perform it for me.', objectives: ['Pick the skill', 'Practise', 'Perform'], difficulty: 4 },
  { category: 'challenge', title: 'Cold Plunge', briefing: '60 seconds of cold shower. Screaming is allowed.', objectives: ['Turn it to cold', 'Survive 60 seconds'], difficulty: 2 },
  // heists (co-op)
  { category: 'heist', title: 'The Big Score', briefing: 'Plan and pull off a full day trip together: route, budget, playlist, food.', objectives: ['Choose the target town', 'Set the budget', 'Build the playlist', 'Execute the trip'], difficulty: 5 },
  { category: 'heist', title: 'Safehouse Makeover', briefing: 'Pick one room and give it a full glow-up together this weekend.', objectives: ['Pick the room', 'Clear it out', 'Buy one new thing', 'Reveal photo'], difficulty: 4 },
  { category: 'heist', title: 'Savings Vault', briefing: 'Together, stash a set amount for a shared dream this month.', objectives: ['Choose the dream', 'Agree the amount', 'Move the money'], difficulty: 4 },
  { category: 'heist', title: 'Bucket List Job', briefing: 'Pick one item from our bucket list and make it happen.', objectives: ['Pick the item', 'Plan it', 'Do it'], difficulty: 5 },
];

export function randomIdea(category?: Category, rnd: () => number = Math.random): MissionIdea {
  const pool = category ? IDEAS.filter((i) => i.category === category) : IDEAS;
  return pool[Math.floor(rnd() * pool.length)];
}
