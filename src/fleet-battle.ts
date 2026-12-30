/**
 * Battles on the four fleet hulls (#85), run by the same `step` as the voyage. Hull, side and faction are
 * independent: the Black Fin can sail any of the four plans. Which way a ship faces is only a matter of drawing. Opt-in only; the voyage keeps
 * `createCombat`.
 */
import { BOARDING, createBoarding } from './boarding';
import { DEFAULT_COMBAT_MODIFIERS, musterPlayer, seeded, soundRooms, SYSTEMS, type Combat, type CombatModifiers, type Pirate, type Rng, type Ship, type System } from './combat';
import { beginCues } from './cues';
import { mountGuns } from './gunnery';
import { createHelm, START_GAP } from './helm';
import { fleet, opponent } from './horizon/fleet';
import { hasSystem, HULL_PLANS, planOf, type HullId } from './plans';
import { openPlan, type Opening } from './rival';
import { PLAYTEST_CAPACITY } from './roster';

/** Equal hulls keep a comparison about layout. Class strength is a balance question for #81. */
export const FLEET_HULL = 180;
export const FLEET_SEED = 61;
/** How far apart the page opens a fight (#80): out of hook range, so that whoever wants to board has to be seen coming. */
export const OPENING_GAP = 1200;

/** The sample crews from the landscape study, then spare hands for crowding tests. */
const HANDS: [id: string, name: string, trait: Pirate['trait']][] = [
  ['kit', 'Kit', 'None'], ['rook', 'Rook', 'Gunner'], ['nell', 'Nell', 'Mender'], ['vesper', 'Vesper', 'Witch-touched'],
  ...['Ada', 'Bo', 'Cove', 'Dax', 'Etta', 'Fox', 'Gale', 'Ivy', 'Lark', 'Moss', 'Hettie', 'Idris', 'Jago', 'Oona', 'Pearl', 'Quin', 'Sal', 'Tess', 'Una', 'Wolf']
    .map((name): [string, string, Pirate['trait']] => [`recruit-${name.toLowerCase()}`, name, 'None']),
];
const RAIDERS = ['Wake', 'Keel', 'Brine', 'Wraith', 'Gull', 'Rust', 'Shoal', 'Murk', 'Spar', 'Cinder', 'Tar', 'Grime', 'Hagg', 'Sump'];

const pirate = (faction: Pirate['faction'], id: string, name: string, trait: Pirate['trait'], post: number): Pirate =>
  ({ id, faction, shipId: faction, transit: null, name, trait, post, room: post, destination: post, travel: 0, morale: 75, health: 100 });

/** Everyone gets a post from the hull's watch list; more hands than watches fill the spaces nobody has yet. */
export function watchPosts(hull: HullId, count: number): number[] {
  const { vessel, spaces } = HULL_PLANS[hull], posts = vessel!.watches!.map(w => w[0]);
  const spare = spaces.map(s => s.id).filter(id => !posts.includes(id)).reverse();
  const inside = spaces.filter(s => s.row > 0).map(s => s.id);
  return Array.from({ length: count }, (_, i) => posts[i] ?? spare[i - posts.length] ?? inside[i % inside.length]);
}
/** Six points across the systems this hull has: guns and ward first, never more than three in one. */
export function fleetPower(hull: HullId): Record<System, number> {
  const power: Record<System, number> = { cannons: 0, ward: 0, sails: 0, pumps: 0 }, fitted = SYSTEMS.filter(s => hasSystem({ hullClass: hull }, s));
  for (let left = 6, i = 0; left > 0 && fitted.some(s => power[s] < 3); i++) {
    const system = fitted[i % fitted.length];
    if (power[system] < 3) { power[system]++; left--; }
  }
  return power;
}
export function makeFleetShip(hull: HullId, count = HULL_PLANS[hull].vessel!.crew): Ship {
  if (!Number.isInteger(count) || count < 1 || count > PLAYTEST_CAPACITY) throw new RangeError('Unsupported playtest crew size');
  const posts = watchPosts(hull, count);
  const ship: Ship = {
    expanded: true, hullClass: hull, hull: FLEET_HULL, maxHull: FLEET_HULL, ward: 0, charge: 0, hitAgo: 9, power: fleetPower(hull),
    rooms: soundRooms(HULL_PLANS[hull].spaces.length), crew: posts.map((post, i) => pirate('player', ...HANDS[i], post)),
  };
  ship.guns = mountGuns(ship);
  return ship;
}
/** The approved pairing: a brigantine or frigate, whichever the captain is not sailing. */
export const rivalHull = (hull: HullId): HullId => opponent(fleet.find(v => v.id === hull)!).id;

export function makeBlackFin(hull: HullId, count = HULL_PLANS[hull].vessel!.crew): Ship {
  const ship = makeFleetShip(hull, 1);
  ship.crew = watchPosts(hull, count).map((post, i) => ({ ...pirate('enemy', `enemy-${i}`, RAIDERS[i] ?? `Hand ${i + 1}`, 'None', post), morale: BOARDING.defenderMorale, health: BOARDING.defenderHealth }));
  if (hasSystem(ship, 'ward')) ship.ward = 12;
  return ship;
}
export interface FleetOptions { enemy?: HullId; enemyCrew?: number; rng?: Rng; modifiers?: CombatModifiers;
  /** The Black Fin's opening plan. Left out, she chooses for herself. */
  opening?: Opening; gap?: number }
export function createFleetCombat(player: Ship, { enemy: hull = rivalHull(player.hullClass!), enemyCrew, rng = seeded(FLEET_SEED), modifiers = DEFAULT_COMBAT_MODIFIERS, opening, gap = START_GAP }: FleetOptions = {}): Combat {
  if (!player.hullClass) throw new Error('Not a fleet hull');
  const enemy = makeBlackFin(hull, enemyCrew);
  musterPlayer(player, modifiers);
  player.guns = mountGuns(player);
  const c: Combat = {
    boarding: createBoarding(player.rooms.length, enemy.rooms.length), modifiers: { ...modifiers, weapon: { ...modifiers.weapon } }, player, enemy,
    paused: true, elapsed: 0, target: planOf(enemy).stations.cannons[0], ghost: false, result: null,
    events: ['All hands to stations. Choose a target, then resume.'], effects: [], rng, spreadClock: 0, incoming: null, shots: [], helm: { ...createHelm(), gap },
  };
  openPlan(c, opening);
  beginCues(c);
  return c;
}
