import { makeShip, type Ship } from './combat';
import { HELM, RAIL, RIGGING } from './locations';

/** The experimental ceiling is a test bound, not a decision about berth upgrades or wages. */
export const VOYAGE_CAPACITY = 5;
export const PLAYTEST_CAPACITY = 24;
export const crewCapacity = (ship: Pick<Ship, 'expanded'>) => ship.expanded ? PLAYTEST_CAPACITY : VOYAGE_CAPACITY;

// Named layout and simulation fixtures only. Port recruits retain their own seeded IDs and traits.
const EXTRA_HANDS = [
  'Ada', 'Bo', 'Cove', 'Dax', 'Etta', 'Fox', 'Gale', 'Hettie', 'Idris', 'Jago',
  'Lark', 'Moss', 'Oona', 'Pearl', 'Quin', 'Sal', 'Tess', 'Una', 'Wolf', 'Zeke',
];
const INTERIOR_POSTS = [2, 4, 5, 0, 1, 3];

/** The normal voyage and the original Ink opener still use makeShip(). */
export function makeExpandedShip(count = 4): Ship {
  if (!Number.isInteger(count) || count < 4 || count > PLAYTEST_CAPACITY) throw new RangeError('Unsupported playtest crew size');
  const ship = makeShip();
  ship.expanded = true;
  ship.crew.push({
    id: 'kit', name: 'Kit', trait: 'None', faction: 'player', shipId: 'player', transit: null,
    room: HELM, destination: HELM, travel: 0, morale: 75, health: 100,
  });
  for (let i = 0; i < count - 4; i++) {
    const name = EXTRA_HANDS[i];
    const post = i === 0 ? RIGGING : i === 1 ? RAIL : INTERIOR_POSTS[(i - 2) % INTERIOR_POSTS.length];
    ship.crew.push({
      id: `recruit-${name.toLowerCase()}`, name, trait: 'None', faction: 'player', shipId: 'player', transit: null,
      post, room: post, destination: post, travel: 0, morale: 75, health: 100,
    });
  }
  return ship;
}
