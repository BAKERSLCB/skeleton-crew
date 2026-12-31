import { BOARDING, allCrew, createBoarding, fall, occupants, engaged, stationary, stepBoarding, melee, updateCapture, finalizeBoarding, shipId, type Faction, type ShipId, type Transit, type BoardingState } from './boarding';
export { queueBoard, queueRetreat, moveCrewById, stepBoarding, finalizeBoarding, occupants } from './boarding';
import type { Ammo } from './ammo';
import { mend } from './canvas';
import { isBound, mayStaff, paceOf, stepCaptives, type Captivity } from './captives';
import { beginCues, emitCue, sweepCues } from './cues';
import type { Job } from './enemy-crew';
import { AVOID, stand, walkTo } from './movement';
import { taskOf, type Task } from './duty';
import { awayNow } from './parties';
import { isJammed, stepJam, strikeChain, type Jam } from './chainshot';
import { FIRE_SHOT, fireTarget, landFire, loadsFire } from './fire-shot';
import { batteryRate, incomingShots, stepGuns, type Gun, type Shot } from './gunnery';
import { stepHarpoons, type Harpoon } from './harpoon';
import { stepCurse, type Curse } from './curse';
import { downTools, isRebel, stepRevolt, stewardOf, type Mind, type Revolt } from './revolt';
import { DODGE, dodgeUnderHelm, escape, helmsman, stepHelm, type HelmState } from './helm';
import { HELM, isDeck, ROOM_NAMES } from './locations';
import { observeBattle, type BattleLedger } from './crew-memory';
import type { RivalState } from './rival';
import { belowWater, hasSystem, kindAt, neighbours, planOf, spaceName, validLocation, type HullId, type Loadout, type OarFit } from './plans';
import { PROFILES, profileOf, type EnemyId } from './profiles';
import { sailCondition, sailLosses } from './sails';
import { createGreatWard, pastGreatWard, stepGreatWard, strikeWard, type GreatWard } from './great-ward';
import { stepStrip, type Strip } from './strip';
import { createPrize, stepPrize, type Prize } from './bell';
import { heist, stepChest, type CargoRaid } from './cargo-raid';
export { ROOM_NAMES } from './locations';
export type System = 'cannons' | 'ward' | 'sails' | 'pumps';
export type Trait = 'Gunner' | 'Mender' | 'Witch-touched' | 'Cutthroat' | 'None';
export const SYSTEMS: System[] = ['cannons', 'ward', 'sails', 'pumps'];
export interface Room { health: number; fire: number; water: number; breach: number }
export interface Pirate { id: string; faction: Faction; shipId: ShipId; transit: Transit | null; name: string; trait: Trait; room: number; destination: number; travel: number; morale: number; health: number;
  /** Rooms still to enter on this walk, in order (#46). Absent while standing still. */
  route?: number[];
  /** Interrupted deck step being retraced, including the next hatch for the cutaway. */
  backtrack?: number[];
  /** A station the captain gave them for this voyage (#45); absent means their `homeStation`. */
  post?: number;
  /** Fleet boarders kept at the landing rail by a defender (#76): the room they go on to once the way is clear. */
  objective?: number;
  /** Enemy pirates aboard their own ship: what they last decided to do (#47). Absent means on duty at their post. */
  job?: Job;
  /** Fleet battles only: how worn out rowing has left them, 0 to 1 (#77). Absent while they are fresh. */
  fatigue?: number;
  /** Fleet voyages only: held aboard now, or once (#78). Absent for everybody who never was. Replaced whole, never changed in place. */
  captivity?: Captivity }
export interface Ship { expanded?: boolean;
  /** One of the four fleet hulls (#85). Absent on the voyage's six-room ship, whose rules and saves are unchanged. */
  hullClass?: HullId;
  /** Fleet hulls only: one entry per cannon room or deck gun. `charge` below is the six-room ship's single gun. */
  guns?: Gun[];
  /** Fleet hulls only: what stands on the mounts of the open deck (#75). Absent means the plan's own fittings. */
  mounts?: Loadout;
  /** Fleet hulls only: which rowing banks have oars (#77). Absent means every bank on the plan; a bank it leaves out has none. */
  oars?: OarFit;
  /** Fleet battles only: one entry per harpoon, with its reload and its line. */
  harpoons?: Harpoon[];
  /** Rigging bays whose canvas has torn since harbour and been sewn (#74), in order. Absent while there are none. */
  patched?: number[];
  /** What the guns load (#74). Absent on a ship that owns no chain shot. */
  ammo?: Ammo;
  hull: number; maxHull: number; ward: number; charge: number; hitAgo: number; power: Record<System, number>; rooms: Room[]; crew: Pirate[] }
/** Structural snapshot seam: C derives these values; no equipment catalog logic lives here. */
export interface CombatModifiers { weapon: { damage: number; reload: number; roomMultiplier: number;
  /** Chainshot only (#25): seconds a hit stops the system in the room it strikes. */
  jam?: number }; damageControlMultiplier: number; wardCapacity: number;
  /** Voyage spoils (#24), absent unless chosen. How hard the captain's boarders hit aboard the enemy, 1 being as usual. */
  boarderMelee?: number;
  /** Voyage spoils (#24): fire and breach taken off each second in the captain's rooms with nobody up in them. */
  emptyRooms?: { fire: number; breach: number } }
export const ENEMY_HULL = { raider: PROFILES['black-fin'].hull, boss: PROFILES['pale-sovereign'].hull } as const;
/** The Black Fin's ward holds this much, whatever the captain carries. */
export const ENEMY_WARD = 12;
export const DEFAULT_COMBAT_MODIFIERS: CombatModifiers = { weapon: { damage: 10, reload: 16, roomMultiplier: 2 }, damageControlMultiplier: 1, wardCapacity: 12 };
export interface Combat { boarding: BoardingState; modifiers: CombatModifiers; player: Ship; enemy: Ship; paused: boolean; elapsed: number; target: number; ghost: boolean;
  /** `escaped` ends fleet battles only (#73): one ship got away, nobody won and nothing is paid. */
  result: 'win' | 'lose' | 'escaped' | null; events: string[]; effects: Effect[]; rng: Rng; spreadClock: number;
  /** Player room the enemy's loading broadside is aimed at; null until the warning window opens. */
  incoming: number | null;
  /** The voyage's raiders only: broadsides she has fired. Every other one is fire shot (#16). */
  broadsides?: number;
  /** The voyage's salvage rig only (#27): what her boarders are doing to our Cargo hold. */
  strip?: Strip;
  /** The voyage's salvage rig only (#28): the bell in her Cargo hold, and who of ours has it. */
  prize?: Prize;
  /** The fleet's pay chest (#122). Only a dedicated raid can end with both ships still afloat. */
  raid?: CargoRaid;
  /** The voyage's Salt Witch only (#30): the great ward her Ward-witch raises. */
  greatWard?: GreatWard;
  /** The enemy system the captain's chainshot has stopped (#25), and for how long. */
  jam?: Jam;
  /** The Pale Sovereign only (#29): her curse, absent until she is down to half hull. And the bell brought to the fight, which breaks it once. */
  curse?: Curse; bell?: { by: string; name: string };
  /** Fleet battles only: cannonballs crossing the water. */
  shots?: Shot[];
  /** Fleet battles only: the water between the ships and both helms (#73). */
  helm?: HelmState;
  /** Fleet battles only: the Black Fin's plan and how it is going (#80). */
  rival?: RivalState;
  /** A linked cruise only (#71): which battle this is, so its result counts once, and what each pirate has been through in it. */
  battleId?: string; ledger?: BattleLedger;
  /** What the free crew brought with them, and people standing up to the captain together (#79). Absent while there is nothing to say. */
  minds?: Mind[]; revolt?: Revolt }
export interface Effect { fromEnemy: boolean; room: number; kind: 'hit' | 'ward' | 'dodge' | 'smothered'; life: number }
/** The enemy commits to a room for the last `warning` seconds of a full-rate reload (#43). */
export const BROADSIDE = { warning: 4, hazardChance: .3, braceMultiplier: .5 } as const;
export const enemyReload = (c: Combat) => profileOf(c).reload;
/** Enemy charge at which the target is chosen. A damaged gun loads slower, so its warning lasts longer than 4 s, never shorter. Fire shot is marked earlier. */
export const aimThreshold = (c: Combat) => 1 - (loadsFire(c) ? FIRE_SHOT : BROADSIDE).warning / enemyReload(c);
export const clamp = (n: number, min = 0, max = 1) => Math.max(min, Math.min(max, n));
/** `state()` is where the sequence has got to; `seeded(state)` carries on from there. */
export type Rng = (() => number) & { state?: () => number };
export function seeded(seed: number): Rng { return Object.assign(() => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }, { state: () => seed | 0 }); }
/** Stable home stations for both starting crews (`crews.ts`) and for enemy crews; recruits start in Quarters. */
export const HOME_STATIONS: Readonly<Record<string, number>> = { rook: 0, nell: 3, vesper: 1, grist: 0, hazel: 3, juno: 4, kit: HELM, 'enemy-0': 4, 'enemy-1': 0, 'enemy-2': 1, 'enemy-helm': HELM };
export const RECRUIT_STATION = 5;
export function homeStation(p: Pick<Pirate, 'id'>): number { return Object.hasOwn(HOME_STATIONS, p.id) ? HOME_STATIONS[p.id] : RECRUIT_STATION; }
/** Where a pirate belongs: the post the captain gave them, or their home station. */
export function postOf(p: Pick<Pirate, 'id' | 'post'>): number { return p.post ?? homeStation(p); }
export const DEFAULT_POWER: Readonly<Record<System, number>> = { cannons: 2, ward: 2, sails: 1, pumps: 1 };
export function legalPower(power: unknown): power is Record<System, number> {
  if (!power || typeof power !== 'object') return false;
  const values = SYSTEMS.map(s => (power as Record<string, unknown>)[s]);
  return values.every(v => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 3) && (values as number[]).reduce((a, b) => a + b, 0) <= 6;
}
export const soundRooms = (count: number): Room[] => Array.from({ length: count }, () => ({ health: 100, fire: 0, water: 0, breach: 0 }));
export function makeShip(hull = 180, withCrew = true): Ship {
  return { hull, maxHull: hull, ward: 12, charge: 0, hitAgo: 9, power: { ...DEFAULT_POWER }, rooms: soundRooms(6), crew: withCrew ? [
    { id: 'rook', faction: 'player', shipId: 'player', transit: null, name: 'Rook', trait: 'Gunner', room: 0, destination: 0, travel: 0, morale: 75, health: 100 },
    { id: 'nell', faction: 'player', shipId: 'player', transit: null, name: 'Nell', trait: 'Mender', room: 3, destination: 3, travel: 0, morale: 75, health: 100 },
    { id: 'vesper', faction: 'player', shipId: 'player', transit: null, name: 'Vesper', trait: 'Witch-touched', room: 1, destination: 1, travel: 0, morale: 75, health: 100 },
  ] : [] };
}
/** `against` names the enemy (#27). `true` is the Pale Sovereign and `false` the Black Fin. */
export function createCombat(player: Ship, against: EnemyId | boolean = false, rng = Math.random, modifiers: CombatModifiers = DEFAULT_COMBAT_MODIFIERS): Combat {
  const id = typeof against === 'string' ? against : against ? 'pale-sovereign' : 'black-fin', foe = PROFILES[id], ghost = id === 'pale-sovereign';
  const enemy = makeShip(foe.hull, false);
  enemy.crew = Array.from({ length: foe.defenders }, (_, i): Pirate => {
    const id = `enemy-${i}`, room = homeStation({ id });
    return { id, faction: 'enemy', shipId: 'enemy', transit: null, name: ['Brine', 'Keel', 'Wraith'][i], trait: 'None', room, destination: room, travel: 0, morale: BOARDING.defenderMorale, health: BOARDING.defenderHealth };
  });
  if (player.expanded) {
    enemy.expanded = true;
    enemy.crew.push({ id: 'enemy-helm', name: 'Wake', faction: 'enemy', shipId: 'enemy', transit: null, trait: 'None',
      room: HELM, destination: HELM, travel: 0, morale: BOARDING.defenderMorale, health: BOARDING.defenderHealth });
  }
  enemy.power = { cannons: 2, ward: 1, sails: foe.sails, pumps: 1 };
  musterPlayer(player, modifiers);
  const c: Combat = { boarding: createBoarding(player.rooms.length, enemy.rooms.length), modifiers: { ...modifiers, weapon: { ...modifiers.weapon } }, player, enemy, paused: true, elapsed: 0, target: 0, ghost, result: null, events: ['All hands to stations. Choose a target, then resume.'], effects: [], rng, spreadClock: 0, incoming: null, ...(foe.fireShot ? { broadsides: 0 } : {}), ...(foe.strips ? { strip: { progress: 0, taken: 0 } } : {}), ...(foe.bell ? { prize: createPrize() } : {}), ...(foe.greatWard && !player.hullClass ? { greatWard: createGreatWard() } : {}) };
  beginCues(c);
  return c;
}
/** Every battle opens with a sound ship and every owned pirate at their post. */
export function musterPlayer(player: Ship, modifiers: CombatModifiers) {
  player.rooms = soundRooms(planOf(player).rooms); delete player.patched; player.ward = hasSystem(player, 'ward') ? modifiers.wardCapacity : 0; player.charge = 0; player.hitAgo = 9;
  // Each battle opens with every owned pirate back at its post: the home station (#13), or a room given in Crew orders (#45). The
  // end-of-battle rescue still lands everyone in Cargo hold; this runs once, on entry.
  const watches = planOf(player).vessel?.watches;
  player.crew.forEach((p, i) => {
    // Somebody held keeps no watch: they are in the hold until told otherwise (#78).
    if (p.captivity) p.captivity = { state: p.captivity.state, story: p.captivity.story, strain: 0 };
    if (watches && isBound(p) && (p.post === undefined || !validLocation(player, p.post))) p.post = planOf(player).haven;
    // Fleet hulls have no stations tied to a name: someone without a legal post takes the next watch.
    if (watches && (p.post === undefined || !validLocation(player, p.post))) p.post = watches[i % watches.length][0];
    if (!validLocation(player, postOf(p))) delete p.post;
    if (!validLocation(player, homeStation(p)) && p.post === undefined) p.post = RECRUIT_STATION;
    p.room = postOf(p); stand(p); p.shipId = 'player'; p.faction = 'player'; p.transit = null; delete p.fatigue; delete p.objective;
  });
  if (!legalPower(player.power)) player.power = { ...DEFAULT_POWER };
}
export function allocate(ship: Ship, system: System, delta: number): boolean {
  if (!hasSystem(ship, system)) return false;
  const next = ship.power[system] + delta;
  if (next < 0 || next > 3 || Object.values(ship.power).reduce((a, b) => a + b, 0) + delta > 6) return false;
  ship.power[system] = next; return true;
}
export function moraleRate(p: Pirate) { return p.morale < 35 ? 0.6 : 1; }
/** Health per second a pirate recovers anywhere safe and unengaged. */
export const REST_RATE = .15;
/**
 * Quarters is the Wayward's sick bay (#50). `rate` is health per second for each hurt pirate resting there,
 * kept below the 5 per second of one attacker (`BOARDING.melee`). Enemy crews have none: see `healingRate`.
 */
export const SICK_BAY = { room: 5, rate: 3 } as const;
/** The room that heals on this hull: an infirmary if she has one, otherwise the first Quarters. */
export const sickBayRoom = (ship: Ship) => planOf(ship).sickBay;
export type SickBayStop = 'captured' | 'fire' | 'flooded';
/** Why the sick bay heals nobody at the moment, or null while it works. Any fire counts, and water deep enough to harm a room. */
export function sickBayStop(c: Combat): SickBayStop | null {
  const id = sickBayRoom(c.player), r = c.player.rooms[id];
  return c.boarding.capture.player[id].captured ? 'captured' : r.fire > 0 ? 'fire' : r.water > AVOID.water ? 'flooded' : null;
}
/**
 * Health per second this pirate gets from the sick bay now; 0 when it does nothing for them. The one source for
 * the simulation and everything on screen. Only the captain's own crew, aboard, conscious, hurt, standing still
 * and not in a fight. Low spirits slow it like everything else they do; a crowd does not.
 */
export function healingRate(c: Combat, p: Pirate, fighting?: Set<Pirate>): number {
  const resting = p.faction === 'player' && p.shipId === 'player' && p.room === sickBayRoom(c.player) && p.health > 0 && p.health < 100
    && stationary(p) && !(fighting ? fighting.has(p) : engaged(c, p));
  return resting && !sickBayStop(c) ? SICK_BAY.rate * moraleRate(p) : 0;
}
export function moveCrew(ship: Ship, index: number, room: number) {
  const p = ship.crew[index];
  if (!p || p.health <= 0 || p.shipId !== p.faction || p.transit || !validLocation(ship, room)) return;
  walkTo(ship.rooms, p, room, planOf(ship));
}
/** Give the posted pirate priority, then the free crew, breaking ties by ID. The cutaway also uses this to preview arrival. */
export const stationPriority = (id: number, a: Pirate, b: Pirate) =>
  Number(postOf(b) === id) - Number(postOf(a) === id) || Number(isBound(a)) - Number(isBound(b)) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
const STAFFED = new Set(['helm', 'rigging', 'harpoon', 'cannons', 'deckgun', 'oars']);
/** Spaces that do their job only with someone at them. */
export const isStation = (ship: Ship, id: number) => ship.hullClass ? STAFFED.has(kindAt(ship, id) ?? '') : ship.expanded === true && isDeck(id);
/**
 * A station has one worker and room for other pirates to pass or stand by.
 * Derive the worker from the people actually there. Moving, boarding, a fight
 * or incapacitation immediately frees the position, even on a paused tick.
 */
export function stationWorker(c: Combat, ship: ShipId, id: number): Pirate | null { return stationHands(c, ship, id)[0] ?? null; }
/** Everyone ready at a station, whoever has first claim to it first. A rowing bank takes two of them (#77). */
export function stationHands(c: Combat, ship: ShipId, id: number): Pirate[] {
  if (c.result || !isStation(c[ship], id)) return [];
  const here = occupants(c, ship, id).filter(p => p.health > 0);
  if (here.some(p => p.faction !== ship || isRebel(c, p))) return [];
  const ready = here.filter(p => stationary(p) && !p.transit && !downTools(c, p) && (!isBound(p) || mayStaff(c, p, id))), steward = stewardOf(c);
  ready.sort((a, b) => stationPriority(id, a, b));
  // Whoever took the wheel from the captain has first claim to it (#79).
  return steward && id === planOf(c[ship]).helm && ready.includes(steward) ? [steward, ...ready.filter(p => p !== steward)] : ready;
}
export function efficiency(ship: Ship, index: number) {
  const r = ship.rooms[index];
  if (!r) return 0;
  return Math.max(.3, r.health / 100 * (1 - r.water * .65));
}
export const SYSTEM_ROOM: Readonly<Record<System, number>> = { cannons: 0, ward: 1, sails: 2, pumps: 3 };
/** The trait that speeds a system up when its owner is on station; Sails and Bilge pumps have none. */
export const SPECIALIST: Readonly<Partial<Record<System, { trait: Trait; boost: number }>>> = { cannons: { trait: 'Gunner', boost: 1.25 }, ward: { trait: 'Witch-touched', boost: 1.5 } };
/** Seconds without a hit before the ward recharges. */
export const WARD_DELAY = 5;
export type SystemProblem = 'captured' | 'unpowered' | 'damaged' | 'patched' | 'flooded' | 'specialist-away' | 'specialist-down' | 'unmanned' | 'absent';
/** `loss` is the share of output this problem alone takes away, 0-1. */
export interface SystemModifier { kind: SystemProblem; loss: number }
export interface SystemOutput {
  /**
   * What the system really does in `dt` seconds. Cannons: share of a reload. Ward: ward points. Pumps:
   * water share drained from each room. Sails: dodge chance per shot, which does not depend on `dt`.
   */
  amount: number;
  /** Ward only: seconds until recharging resumes after a hit. `amount` applies from then on. */
  wait: number;
  /** The specialist speeding it up now, if any. */
  specialist: Pirate | null;
  /** What holds it back, largest first. A specialist who is down comes last: nothing in battle fixes that. */
  problems: SystemModifier[];
}
/** On a fleet hull a specialist with any of these to do is not tending the machinery. */
const HANDS_FULL = new Set<Task | null>(['fire', 'breach', 'bail', 'repair']);
/** Losses that would read as "100% condition" or "0% flooded" are not worth naming. */
const NOTICEABLE = .005;
/**
 * The one source of a system's effective output (#44). `step` and `impact` apply this number and the rail
 * and explanations show it, so they cannot disagree. The order of the arithmetic is deliberate: regrouping
 * it changes the last bits and, over a battle, the tick a shot fires on.
 */
export function systemOutput(c: Combat, ship: Ship, system: System, dt = 1, fighting?: Set<Pirate>): SystemOutput {
  const id = shipId(c, ship), stations = planOf(ship).stations[system], power = ship.power[system], expert = SPECIALIST[system];
  if (!stations.length) return { amount: 0, wait: 0, specialist: null, problems: [{ kind: 'absent', loss: 1 }] };
  // A hull with several of the same station gets the average of them, so losing one never silences the rest.
  const mean = (value: (index: number) => number) => stations.reduce((sum, index) => sum + value(index), 0) / stations.length;
  const isCaptured = (index: number) => c.boarding.capture[id][index].captured;
  const captured = stations.every(isCaptured), jammed = isJammed(c, ship, stations[0]), condition = jammed ? 0 : mean(index => isCaptured(index) ? 0 : efficiency(ship, index));
  const experts = expert ? ship.crew.filter(p => p.trait === expert.trait && !isBound(p) && !downTools(c, p)) : [];
  const busy = (p: Pirate) => !!ship.hullClass && HANDS_FULL.has(taskOf(c, p, fighting));
  const specialist = experts.find(p => p.shipId === id && stations.includes(p.room) && p.health > 0 && stationary(p) && !(fighting ? fighting.has(p) : engaged(c, p)) && !busy(p)) ?? null;
  const boost = expert && specialist ? expert.boost : 1;
  const amount = system === 'cannons' && ship.guns ? batteryRate(c, ship, dt, fighting) : system === 'cannons' ? dt / (id === 'enemy' ? enemyReload(c) : c.modifiers.weapon.reload) * power / 2 * condition * boost
    : system === 'ward' ? .18 * power * condition * boost * dt
    : system === 'sails' ? c.helm ? dodgeUnderHelm(c, id, power * .05 * sailCondition(c, id), fighting) : power * .05 * condition
    : power * .035 * condition * dt;
  const problems: SystemModifier[] = [];
  // A fleet ship's canvas is weighed bay by bay (#74), so what holds it back is too.
  const canvas = system === 'sails' && c.helm ? sailLosses(c, id) : null;
  if (canvas && canvas.captured >= NOTICEABLE && !captured) problems.push({ kind: 'captured', loss: canvas.captured });
  if (captured) problems.push({ kind: 'captured', loss: 1 });
  if (power <= 0) problems.push({ kind: 'unpowered', loss: 1 });
  else if (system === 'cannons' && ship.guns && !captured && amount <= 0) problems.push({ kind: 'unmanned', loss: 1 });
  else if (system === 'sails' && c.helm && !captured && !helmsman(c, id, fighting)) problems.push({ kind: 'unmanned', loss: 1 - DODGE.adrift });
  const damage = canvas?.damaged ?? 1 - mean(index => ship.rooms[index].health) / 100, flood = canvas?.flooded ?? mean(index => ship.rooms[index].water) * .65;
  if (damage >= NOTICEABLE) problems.push({ kind: canvas?.stuck ? 'patched' : 'damaged', loss: damage });
  if (flood >= NOTICEABLE) problems.push({ kind: 'flooded', loss: flood });
  if (expert && !specialist && experts.length) {
    problems.push({ kind: experts.some(p => p.health > 0) ? 'specialist-away' : 'specialist-down', loss: 1 - 1 / expert.boost });
  }
  const last = (m: SystemModifier) => Number(m.kind === 'specialist-down');
  if (problems.length > 1) problems.sort((a, b) => last(a) - last(b) || b.loss - a.loss);
  return { amount, wait: system === 'ward' ? Math.max(0, WARD_DELAY - ship.hitAgo) : 0, specialist, problems };
}
/** The home pirate bracing one of the player's rooms: conscious, standing still and not in a fight. */
export function bracingPirate(c: Combat, room: number): Pirate | null {
  if (!c.player.rooms[room]) return null;
  return occupants(c, 'player', room).find(p => p.faction === 'player' && p.health > 0 && !isBound(p) && !downTools(c, p) && stationary(p) && !engaged(c, p)) ?? null;
}
export interface Broadside { room: number; seconds: number; held: boolean; bracer: Pirate | null;
  /** Fire shot (#16): the ward does not stop it, and whoever braces smothers it. */
  fire?: true;
  /** Fleet battles: the enemy gun that fired or is about to. */
  gun?: number }
/** The enemy's committed shot, or null. `held` means the guns are stalled, so the shot waits; `seconds` is then Infinity. */
export function incomingBroadside(c: Combat): Broadside | null {
  if (c.enemy.guns) return incomingShots(c)[0] ?? null;
  const room = c.incoming ?? null;
  if (c.result || room === null || !c.player.rooms[room]) return null;
  const rate = systemOutput(c, c.enemy, 'cannons').amount;
  return { room, seconds: rate > 0 ? (1 - c.enemy.charge) / rate : Infinity, held: rate <= 0, bracer: bracingPirate(c, room), ...(loadsFire(c) ? { fire: true as const } : {}) };
}
export function impact(c: Combat, defender: Ship, roomIndex: number, damage: number, fromEnemy: boolean, roomMultiplier = 2, launched = false): Effect['kind'] | undefined {
  if (!defender.rooms[roomIndex]) return undefined;
  let kind: Effect['kind'] = 'hit', bracer: Pirate | null = null;
  const ship = shipId(c, defender), attacker = ship === 'player' ? 'enemy' : 'player';
  if (!launched) emitCue(c, { kind: 'cannon', ship: attacker, room: roomIndex });
  if (c.rng() < systemOutput(c, defender, 'sails').amount) { kind = 'dodge'; emitCue(c, { kind: 'dodge', ship, room: roomIndex }); }
  else {
    defender.hitAgo = 0;
    if (ship === 'enemy' && c.greatWard) {
      const past = damage * pastGreatWard(c, roomIndex);
      if (c.greatWard.phase === 'up') emitCue(c, { kind: 'ward-hit', ship, room: roomIndex, amount: damage - past });
      damage = past; strikeWard(c, roomIndex);
    }
    const wardBefore = defender.ward;
    const absorbed = Math.min(defender.ward, damage); defender.ward -= absorbed; damage -= absorbed;
    if (absorbed > 0) emitCue(c, { kind: 'ward-hit', ship, room: roomIndex, amount: absorbed });
    if (wardBefore > 0 && defender.ward <= 0) emitCue(c, { kind: 'ward-break', ship, room: roomIndex });
    if (damage > 0) emitCue(c, { kind: 'impact', ship, room: roomIndex, amount: damage });
    if (damage <= 0) kind = 'ward';
    if (damage > 0) {
      const r = defender.rooms[roomIndex];
      defender.hull = Math.max(0, defender.hull - damage);
      r.health = Math.max(0, r.health - damage * roomMultiplier);
      // Bracing changes the odds, never the number of rolls, so matched seeds stay comparable.
      if (ship === 'player') bracer = bracingPirate(c, roomIndex);
      const chance = BROADSIDE.hazardChance * (bracer ? BROADSIDE.braceMultiplier : 1);
      if (c.rng() < chance) r.fire = clamp(r.fire + .35);
      if (belowWater(planOf(defender), roomIndex) && c.rng() < chance) r.breach = clamp(r.breach + .4);
      for (const p of occupants(c, shipId(c, defender), roomIndex)) p.morale = Math.max(0, p.morale - 3);
    }
  }
  c.effects.push({ fromEnemy, room: roomIndex, kind, life: 1.1 });
  const side = fromEnemy ? 'Our' : 'Enemy';
  c.events.push(kind === 'dodge' ? `${side} ship evaded a broadside.` : kind === 'ward' ? `${side} ward caught the cannonball.` : `${side} ${spaceName(defender, roomIndex).toLowerCase()} hit!${bracer ? ` ${bracer.name} braced it.` : ''}`);
  c.events = c.events.slice(-24);
  return kind;
}
function systems(c: Combat, ship: Ship, dt: number, enemy: boolean, fighting: Set<Pirate>) {
  ship.hitAgo += dt;
  const ward = systemOutput(c, ship, 'ward', dt, fighting);
  if (ward.wait <= 0 && ward.amount > 0) ship.ward = Math.min(enemy ? ENEMY_WARD : c.modifiers.wardCapacity, ship.ward + ward.amount);
  if (!ship.guns) ship.charge = Math.min(1, ship.charge + systemOutput(c, ship, 'cannons', dt, fighting).amount);
  for (let i = 0; i < ship.rooms.length; i++) {
    const r = ship.rooms[i];
    // A dry, sound room has nothing to drain, so most rooms need no reading of the pumps.
    if (r.water > 0 || r.breach > 0) r.water = clamp(r.water + (r.breach * .10 - systemOutput(c, ship, 'pumps').amount) * dt);
    if (r.fire > 0) {
      r.fire = clamp(r.fire + .008 * dt - r.water * .03 * dt);
      r.health = Math.max(0, r.health - r.fire * .9 * dt);
      ship.hull = Math.max(0, ship.hull - r.fire * .045 * dt);
    }
    if (r.water > .4) r.health = Math.max(0, r.health - r.water * .35 * dt);
    if (r.water > .85) ship.hull = Math.max(0, ship.hull - .08 * dt);
    const tending = enemy ? undefined : c.modifiers.emptyRooms;
    if (tending && (r.fire > 0 || r.breach > 0) && !c.boarding.capture.player[i].captured && !occupants(c, 'player', i).some(p => p.health > 0)) { r.fire = Math.max(0, r.fire - tending.fire * dt); r.breach = Math.max(0, r.breach - tending.breach * dt); }
    // The six-room raider mends untended rooms by itself. A fleet crew has hands enough to do it in person.
    if (enemy && !ship.hullClass && occupants(c, 'enemy', i).length === 0 && !c.boarding.capture.enemy[i].captured) { r.fire = Math.max(0, r.fire - .012 * dt); r.breach = Math.max(0, r.breach - .008 * dt); r.health = Math.min(100, r.health + .45 * dt); }
  }
}
/** Water a pirate throws out by hand each second on a hull without pumps. */
export const BAIL_RATE = .06;
/** Returns everyone on a fleet hull whose hands went into a fire, a leak or a repair in this step. */
function crewWork(c: Combat, dt: number, fightingCrew: Set<Pirate>): Set<Pirate> {
  const spent = new Set<Pirate>();
  for (const p of [...c.player.crew, ...c.enemy.crew]) {
    if (p.health <= 0 || p.transit?.phase === 'crossing') continue;
    const fighting = fightingCrew.has(p);
    const ship = c[p.shipId], r = ship.rooms[p.room];
    if (!r) {
      // No room machinery, fire or flood on the open deck. Melee still applies.
      if (!fighting) p.health = Math.min(100, p.health + REST_RATE * dt);
      continue;
    }
    const rate = moraleRate(p) * (1 - r.water * .55);
    const task = ship.hullClass ? taskOf(c, p, fightingCrew) : null;
    if (task) {
      if (HANDS_FULL.has(task)) spent.add(p);
      const work = dt * rate * paceOf(p) * (p.trait === 'Mender' && !isBound(p) ? 1.8 : 1) * (p.faction === 'player' ? c.modifiers.damageControlMultiplier : 1);
      if (task === 'fire') r.fire = Math.max(0, r.fire - .20 * work);
      else if (task === 'breach') r.breach = Math.max(0, r.breach - .12 * work);
      else if (task === 'bail') r.water = Math.max(0, r.water - BAIL_RATE * work);
      else if (task === 'repair') mend(ship, p.room, 3 * work);
    } else if (!ship.hullClass && stationary(p) && !fighting && p.shipId === p.faction) {
      const repair = dt * rate * (p.trait === 'Mender' ? 1.8 : 1) * (p.faction === 'player' ? c.modifiers.damageControlMultiplier : 1);
      if (r.fire > 0) r.fire = Math.max(0, r.fire - .20 * repair);
      else if (r.breach > 0) r.breach = Math.max(0, r.breach - .12 * repair);
      else r.health = Math.min(100, r.health + 3 * repair);
    }
    const healthRate = r.fire > .05 ? -r.fire * 2.5 : r.water > .7 ? -.3 : fighting ? 0 : (task && task !== 'heal' ? 0 : healingRate(c, p, fightingCrew)) || REST_RATE;
    p.health = clamp(p.health + healthRate * dt, 0, 100);
    p.morale = clamp(p.morale - (r.fire > .1 || r.water > .6 ? .25 : 0) * dt, 0, 100);
    if (p.health <= 0) fall(c, p);
  }
  return spent;
}
function settle(c: Combat) {
  if (c.player.hull <= 0) c.result = 'lose';
  else if (c.enemy.hull <= 0) c.result = heist(c) ? 'lose' : 'win';
  else if (heist(c) && c.raid!.chest.state === 'home') c.result = 'win';
  else if (heist(c) && !c.player.crew.some(p => p.health > 0)) c.result = 'lose';
  else if (c.helm && escape(c)) c.result = 'escaped';
  if (c.result) { c.paused = true; c.incoming = null; if (c.helm) c.helm.away = awayNow(c); if (c.result === 'win' && !heist(c)) finalizeBoarding(c); }
}
export function step(c: Combat, dt: number) {
  if (c.paused || c.result || dt <= 0) return;
  settle(c); if (c.result) { sweepCues(c); return; }
  c.elapsed += dt;
  stepJam(c, dt); stepBoarding(c, dt);
  const fighting = new Set(allCrew(c).filter(p => p.health > 0 && p.transit?.phase !== 'crossing' && engaged(c, p)));
  melee(c, dt);
  const spent = crewWork(c, dt, fighting);
  updateCapture(c, dt); stepStrip(c, dt); stepPrize(c);
  // Whoever has just finished a repair steers or rows from the next step on: one pair of hands, one job (#77).
  if (c.helm) stepHelm(c, dt, new Set([...fighting, ...spent]));
  if (c.player.hullClass) { stepCaptives(c, dt, fighting); stepRevolt(c, dt); }
  systems(c, c.player, dt, false, fighting);
  systems(c, c.enemy, dt, true, fighting);
  c.spreadClock += dt;
  if (c.spreadClock >= 4) {
    c.spreadClock -= 4;
    for (const ship of [c.player, c.enemy]) {
      const fires = ship.rooms.map(r => r.fire);
      fires.forEach((fire, i) => {
        if (fire > .45 && c.rng() < fire * .25) {
          const adjacent = neighbours(planOf(ship), i).filter(n => ship.rooms[n]);
          const to = adjacent[Math.floor(c.rng() * adjacent.length)];
          ship.rooms[to].fire = clamp(ship.rooms[to].fire + .18);
        }
      });
    }
  }
  if (c.shots) { stepGuns(c, dt, fighting); stepHarpoons(c, dt, fighting); }
  else if (c.player.charge >= 1 && systemOutput(c, c.player, 'cannons').amount > 0) { c.player.charge = 0; strikeChain(c, c.target, impact(c, c.enemy, c.target, c.modifiers.weapon.damage, false, c.modifiers.weapon.roomMultiplier)); }
  // The enemy commits to a room once, late in the reload. Stalled guns hold both the charge and the
  // target; ward, dodge and bracing are all decided when the shot lands.
  if (!c.shots && systemOutput(c, c.enemy, 'cannons').amount > 0) {
    if ((c.incoming ?? null) === null && c.enemy.charge >= aimThreshold(c)) c.incoming = loadsFire(c) ? fireTarget(c) : Math.floor(c.rng() * 6);
    if (c.enemy.charge >= 1) {
      const room = c.incoming!, fire = loadsFire(c); c.enemy.charge = 0; c.incoming = null;
      if (fire) landFire(c, room); else impact(c, c.player, room, profileOf(c).damage, true);
      if (c.broadsides !== undefined) c.broadsides++;
    }
  }
  c.effects = c.effects.filter(e => (e.life -= dt) > 0);
  // Losing takes precedence for simultaneous sinking; defeat freezes the final snapshot.
  if (c.raid) stepChest(c, dt);
  settle(c); stepCurse(c, dt); stepGreatWard(c, dt);
  if (c.ledger) observeBattle(c.ledger, c, dt);
  c.events = c.events.slice(-24);
  sweepCues(c);
}
