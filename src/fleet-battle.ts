/**
 * Battles on the four fleet hulls (#85), run by the same `step` as the voyage. Hull, side and faction are
 * independent: the Black Fin can sail any of the four plans. Which way a ship faces is only a matter of drawing. Opt-in only; the voyage keeps
 * `createCombat`.
 */
import { BOARDING, createBoarding } from './boarding';
import { DEFAULT_COMBAT_MODIFIERS, musterPlayer, seeded, soundRooms, SYSTEMS, type Combat, type CombatModifiers, type Pirate, type Rng, type Ship, type System } from './combat';
import { createLedger } from './crew-memory';
import { beginCues } from './cues';
import { mountGuns } from './gunnery';
import { mountHarpoons } from './harpoon';
import { createHelm, setHelm, START_GAP } from './helm';
import { fleet, opponent } from './horizon/fleet';
import { fittedPlan, hasSystem, HULL_PLANS, isLoadout, isOarFit, planOf, type HullId, type Loadout, type OarFit } from './plans';
import { openPlan, planPower, type Opening } from './rival';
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

/**
 * Everyone gets a post from the hull's watch list; more hands than watches fill the spaces nobody has yet, the
 * mounts of the open deck first. Nobody is posted to a mount or a rowing bank with nothing in it, except at the rail.
 */
export function watchPosts(hull: HullId, count: number, mounts?: Loadout, oars?: OarFit): number[] {
  const plan = fittedPlan(hull, mounts, oars), bare = (id: number) => plan.spaces[id].kind === 'empty' && id !== plan.rail;
  const { vessel, spaces } = plan, posts = vessel!.watches!.map(w => w[0]).filter(id => !bare(id));
  const free = spaces.map(s => s.id).filter(id => !posts.includes(id) && !bare(id)).reverse(), mount = (id: number) => plan.sockets.includes(id);
  const spare = [...free.filter(mount).reverse(), ...free.filter(id => !mount(id))];
  const inside = spaces.filter(s => s.row > 0 && !bare(s.id)).map(s => s.id);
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
const checkFit = (hull: HullId, mounts?: Loadout, oars?: OarFit) => {
  if (mounts && !isLoadout(hull, mounts)) throw new RangeError('Nothing like that can be mounted there');
  if (oars && !isOarFit(hull, oars)) throw new RangeError('No oars can be fitted there');
};
/** `mounts` says what stands on the open deck and `oars` which rowing banks are fitted; leave them out for what is on the plan. */
export function makeFleetShip(hull: HullId, count = HULL_PLANS[hull].vessel!.crew, mounts?: Loadout, oars?: OarFit): Ship {
  if (!Number.isInteger(count) || count < 1 || count > PLAYTEST_CAPACITY) throw new RangeError('Unsupported playtest crew size');
  checkFit(hull, mounts, oars);
  const posts = watchPosts(hull, count, mounts, oars);
  const ship: Ship = {
    expanded: true, hullClass: hull, hull: FLEET_HULL, maxHull: FLEET_HULL, ward: 0, charge: 0, hitAgo: 9, power: fleetPower(hull),
    rooms: soundRooms(HULL_PLANS[hull].spaces.length), crew: posts.map((post, i) => pirate('player', ...HANDS[i], post)), ...(mounts ? { mounts: { ...mounts } } : {}), ...(oars ? { oars: { ...oars } } : {}),
  };
  ship.guns = mountGuns(ship); ship.harpoons = mountHarpoons(ship);
  return ship;
}
/** The approved pairing: a brigantine or frigate, whichever the captain is not sailing. */
export const rivalHull = (hull: HullId): HullId => opponent(fleet.find(v => v.id === hull)!).id;

export function makeBlackFin(hull: HullId, count = HULL_PLANS[hull].vessel!.crew, mounts?: Loadout, oars?: OarFit): Ship {
  const ship = makeFleetShip(hull, 1, mounts, oars);
  ship.power = planPower(ship, 'guns');
  ship.crew = watchPosts(hull, count, mounts, oars).map((post, i) => ({ ...pirate('enemy', `enemy-${i}`, RAIDERS[i] ?? `Hand ${i + 1}`, 'None', post), morale: BOARDING.defenderMorale, health: BOARDING.defenderHealth }));
  if (hasSystem(ship, 'ward')) ship.ward = 12;
  return ship;
}
export interface FleetOptions { enemy?: HullId; enemyCrew?: number; rng?: Rng; modifiers?: CombatModifiers;
  /** One marked chest. A linked battle offers bonus plunder, a standalone raid ends on its return. */
  raid?: boolean;
  /** Refits the captain's ship before the battle; what she already has when left out. See `refit` for who moves. */
  mounts?: Loadout;
  /** What the Black Fin has on her open deck; her plan's own fittings when left out. */
  enemyMounts?: Loadout;
  /** The rowing banks fitted on the captain's ship and on the Black Fin (#77); every bank on the plan when left out. */
  oars?: OarFit; enemyOars?: OarFit;
  /** The captain owns chain shot. */
  chain?: boolean;
  /** For a battle whose result somebody is waiting for (#71). It also keeps a ledger for crew memories. */
  battleId?: string;
  /** The Black Fin's opening plan (#80). Left out, she chooses for herself. */
  opening?: Opening; gap?: number }
/**
 * Fits out the captain's ship and finds everyone a post on her as she now is, whether the fitting is new or came with
 * her. Someone whose mount or bank has gone takes the first post nobody has. Someone without a post takes the one a
 * new ship would give them, or else the same. The rest stay where the captain put them.
 */
function refit(player: Ship, mounts = player.mounts, oars = player.oars) {
  checkFit(player.hullClass!, mounts, oars);
  if (!mounts && !oars) return;
  if (mounts) player.mounts = { ...mounts };
  if (oars) player.oars = { ...oars };
  const { spaces, rail } = planOf(player), posts = watchPosts(player.hullClass!, player.crew.length + spaces.length, player.mounts, player.oars);
  player.crew.forEach((p, i) => {
    const post = p.post === undefined ? undefined : spaces[p.post];
    if (post && (post.kind !== 'empty' || post.id === rail)) return;
    // With every space taken they share one, but never a bare mount.
    p.post = (post ? posts : [posts[i], ...posts]).find(id => !player.crew.some(q => q.post === id)) ?? posts[i];
  });
}
export function createFleetCombat(player: Ship, { enemy: hull = rivalHull(player.hullClass!), enemyCrew, rng = seeded(FLEET_SEED), modifiers = DEFAULT_COMBAT_MODIFIERS, mounts, enemyMounts, oars, enemyOars, chain, battleId, opening, raid, gap = START_GAP }: FleetOptions = {}): Combat {
  if (!player.hullClass) throw new Error('Not a fleet hull');
  const enemy = makeBlackFin(hull, enemyCrew, enemyMounts, enemyOars);
  refit(player, mounts, oars);
  if (chain) player.ammo ??= 'round';
  musterPlayer(player, modifiers);
  player.guns = mountGuns(player); player.harpoons = mountHarpoons(player);
  const c: Combat = {
    boarding: createBoarding(player.rooms.length, enemy.rooms.length), modifiers: { ...modifiers, weapon: { ...modifiers.weapon } }, player, enemy,
    paused: true, elapsed: 0, target: planOf(enemy).stations.cannons[0], ghost: false, result: null,
    events: ['All hands to stations. Choose a target, then resume.'], effects: [], rng, spreadClock: 0, incoming: null, shots: [], helm: { ...createHelm(), gap },
  };
  openPlan(c, opening);
  if (raid) c.raid = { kind: battleId ? 'bonus' : 'heist', chest: { state: 'hold' } };
  if (battleId) { c.battleId = battleId; c.ledger = createLedger(c); }
  beginCues(c);
  return c;
}

/** Both ships want to board. Every hull can reach the line with its starting crew, including the sloop. */
export function createHeist(hull: HullId): Combat {
  const c = createFleetCombat(makeFleetShip(hull), { raid: true, opening: 'board', gap: OPENING_GAP, chain: true });
  setHelm(c, 'close');
  return c;
}
