/**
 * The fleet cruise (#71): six linked battles on one hull, with a harbour before each, where a captain can take people
 * on, mend the ship and fit her out. It is separate from the voyage in `run.ts`, which it neither reads nor changes.
 *
 * This is the state and everything that can be done in harbour. `cruise-battle.ts` goes to sea and back,
 * `cruise-view.ts` puts a harbour into words and `cruise-save.ts` keeps it. Every action checks first, changes
 * nothing when it refuses, and settles an offer under its id, once, so a second tap or a reload cannot repeat it.
 */
import { isBound, isHeld, type Deed } from '../captives';
import { clamp, type Pirate, type Room, type Ship } from '../combat';
import { ensureRecords, remember, type CrewMemory } from '../crew-memory';
import { makeFleetShip, watchPosts } from '../fleet-battle';
import { HULL_PLANS, spaceName, type HullId } from '../plans';
import { PLAYTEST_CAPACITY } from '../roster';
import { castOff } from './cruise-captives';
import type { RevoltRecord } from './cruise-revolt';
import { battleId, battleSeed, harbourAt, LEGS, waters, type Meeting, type Stranger } from './cruise-chart';
import { asFitted, ITEM_NAMES, launchFittings, usable, type Item, type Loadout, type Spares } from './cruise-fittings';

export const START_GOLD = 25;
export const STARTERS = 4;
export const BERTHS: Readonly<Record<HullId, number>> = { sloop: 8, brigantine: 12, frigate: 18, galleon: 24 };
/** Gold. Hull is sold in lots of `lot` points, a room by each quarter of it that is gone. */
export const PRICES = { lot: 30, hullPerGold: 2, roomQuarter: 3, deckgun: 60, harpoon: 45, oars: 40, chain: 30 } as const;
/** A night in a quiet cove. */
export const COVE = { hull: 20, room: 25, health: 30, morale: 10 } as const;

export type Phase = 'harbour' | 'sea' | 'over';
/** `away`: the flagship is still afloat, and so are we. */
export type Ending = 'won' | 'away' | 'lost';
/** How an offer or a battle was settled. */
export const SETTLEMENTS = ['joined', 'declined', 'salvage', 'bought', 'rested', 'won', 'escaped', 'lost', 'freed', 'held', 'plunder'] as const;
export type Settlement = typeof SETTLEMENTS[number];
export interface Lost { id: string; name: string; leg: number; /** `gone`: one of the crew who left in the boat with others (#79). */
  how: 'dead' | 'left behind' | 'gone';
  /** Whoever was ever held here keeps their story, whatever became of them (#78). */
  story?: Deed[] }
/** Somebody we held who is free and gone. Their story ends with `left`. */
export interface Ashore { id: string; name: string; story: Deed[] }
/** Somebody who came off the ship we have just beaten, and waits for the captain's word. `water`: they were pulled out of it. */
export interface Survivor { id: string; health: number; water: boolean }
export interface Cruise {
  seed: number;
  /** Tells apart two cruises with the same seed and hull, so that neither can go on with the other's battle. It changes nothing else. */
  start: number;
  hull: HullId;
  /** 1 to 6. */
  leg: number;
  phase: Phase; ending: Ending | null; gold: number;
  /** The ship and everyone aboard, as they lie in harbour. At sea this is still how she sailed; the battle has its own copy. */
  player: Ship;
  memory: CrewMemory;
  loadout: Loadout; spares: Spares;
  /** Everyone who was once aboard and is not now. Nobody here can join again. */
  lost: Lost[];
  /** From the battle just won, until each is settled or we sail, when the rest go free (#78). */
  survivors: Survivor[];
  ashore: Ashore[];
  /** Every time people stood up to the captain (#79), at most once a battle. */
  revolts: RevoltRecord[];
  settled: Record<string, Settlement>;
  /** The battle whose result this cruise is waiting for. */
  battle: { id: string; seed: number } | null;
  log: LogLine[];
}
/** `lasting` lines say how a battle ended and who was lost. They are never dropped to make room. */
export interface LogLine { leg: number; text: string; lasting?: true }
export type Done = { ok: true } | { ok: false; reason: string };
export const done: Done = { ok: true };
export const refuse = (reason: string): Done => ({ ok: false, reason });
export const LOG_LIMIT = 80;
export function note(cruise: Cruise, text: string, lasting = false) {
  const log: LogLine[] = [...cruise.log, { leg: cruise.leg, text, ...(lasting ? { lasting } : {}) }];
  if (log.length > LOG_LIMIT) log.splice(Math.max(0, log.findIndex(l => !l.lasting)), 1);
  cruise.log = log;
}
/** What `crew-memory.ts` reads and writes. One leg leaves each memory once. */
export const recorder = (cruise: Cruise) => ({ player: cruise.player, memory: cruise.memory, arrival: cruise.leg });

const isSeed = (n: number) => Number.isInteger(n) && n >= 0 && n <= 0xffffffff;
/** `start` should be new for every cruise a captain begins, unless its seed is. */
export function createCruise(seed: number, hull: HullId, start = 0): Cruise {
  if (!isSeed(seed) || !isSeed(start) || !Object.hasOwn(HULL_PLANS, hull)) throw new RangeError('Not a cruise');
  const cruise: Cruise = {
    seed, start, hull, leg: 1, phase: 'harbour', ending: null, gold: START_GOLD, player: makeFleetShip(hull, STARTERS), memory: { crew: [] },
    loadout: launchFittings(hull), spares: { deckgun: 0, harpoon: 0, oars: 0 }, lost: [], survivors: [], ashore: [], revolts: [], settled: {}, battle: null, log: [],
  };
  ensureRecords(cruise);
  note(cruise, `The ${HULL_PLANS[hull].vessel!.name} lies at ${harbourAt(seed, 1).name} with four hands, ${START_GOLD} gold and the Black Fin somewhere ahead.`);
  return cruise;
}

// ---- people ------------------------------------------------------------------------
export const berths = (cruise: Pick<Cruise, 'hull'>) => BERTHS[cruise.hull];
export const spaceLeft = (cruise: Cruise) => berths(cruise) - cruise.player.crew.length;
/**
 * A post for somebody new: the wheel and the main battery first, then the ward for somebody with the craft if nobody has
 * it, a gun nobody works, the pumps for a mender, or the next watch. A gun does nothing without somebody at it. The pumps
 * work alone, and a second hand with the craft adds nothing to the ward (#81).
 */
export function openPost(cruise: Cruise, trait: Pirate['trait']): number {
  const { hull, player } = cruise, kept = new Set(player.crew.map(p => p.post)), { stations, rail } = HULL_PLANS[hull];
  // A mount with nothing on it is only deck. The rail is worth a pair of eyes either way: boarders land there.
  const free = (id: number) => !kept.has(id) && (id === rail || cruise.loadout.mounts[id] !== 'empty');
  const list = watchPosts(hull, PLAYTEST_CAPACITY), ward = trait === 'Witch-touched' && stations.ward.every(free) ? stations.ward[0] : undefined;
  return list.slice(0, 2).find(free) ?? ward ?? stations.cannons.find(free) ?? (trait === 'Mender' ? stations.pumps.find(free) : undefined) ?? list.find(free) ?? list[player.crew.length % list.length];
}
export const sailor = (p: Pick<Pirate, 'id' | 'name' | 'trait' | 'health' | 'morale' | 'captivity'>, post: number): Pirate =>
  ({ ...(p.captivity ? { captivity: { state: p.captivity.state, story: p.captivity.story, strain: 0 } } : {}), id: p.id, faction: 'player', shipId: 'player', transit: null, name: p.name, trait: p.trait, post, room: post, destination: post, travel: 0, morale: p.morale, health: p.health });
/** The only way aboard after the start. */
function join(cruise: Cruise, person: Stranger) {
  cruise.player.crew.push(sailor(person, openPost(cruise, person.trait)));
  ensureRecords(cruise);
}

// ---- what is on offer ----------------------------------------------------------------
export interface YardOffer { id: string; price: number; repair?: { hull: number } | { room: number; health: number }; item?: Item | 'chain' }
export const coveId = (leg: number) => `${leg}:cove`;
/**
 * Everything this yard has or had to offer the ship. A repair already paid for keeps its row, at no price and with nothing
 * left to gain, and a further lot of timber goes to the end, so buying one thing never moves another. Each lot has its own
 * number, so paying twice for one is impossible.
 */
export function yardOffers(cruise: Cruise): YardOffer[] {
  const { leg, player, settled } = cruise, offers: YardOffer[] = [], more: YardOffer[] = [];
  const gain = Math.min(PRICES.lot, player.maxHull - player.hull);
  for (let lot = 1, open = true; open; lot++) {
    const id = `${leg}:hull:${lot}`, rows = lot === 1 ? offers : more;
    open = Object.hasOwn(settled, id);
    if (open) rows.push({ id, price: 0, repair: { hull: 0 } });
    else if (gain > 0) rows.push({ id, price: Math.ceil(gain / PRICES.hullPerGold), repair: { hull: gain } });
  }
  player.rooms.forEach(({ health }, room) => {
    const id = `${leg}:room:${room}`;
    if (health < 100 || Object.hasOwn(settled, id)) offers.push({ id, price: Math.ceil((100 - health) / 25) * PRICES.roomQuarter, repair: { room, health } });
  });
  for (const item of ['deckgun', 'harpoon', 'oars', 'chain'] as const) offers.push({ id: `${leg}:${item}`, price: PRICES[item], item });
  return [...offers, ...more];
}
export const inHarbour = (cruise: Cruise): Done => cruise.phase === 'harbour' ? done : refuse(cruise.phase === 'sea' ? 'We are at sea' : 'The cruise is over');
export const purse = (cruise: Cruise, price: number): Done => cruise.gold >= price ? done : refuse(`Need ${price - cruise.gold} more gold`);
const SETTLED: Record<Settlement, string> = { joined: 'Already aboard', declined: 'Already sent on their way', salvage: 'We took the salvage instead', bought: 'Already bought', rested: 'Already rested here', won: 'Already fought', escaped: 'Already fought', lost: 'Already fought', freed: 'Already free', held: 'Already held aboard', plunder: 'Chest already counted' };
/** The one gate for every offer: in harbour, not settled, and lying here. */
export function open(cruise: Cruise, id: string): Done {
  const here = inHarbour(cruise);
  if (!here.ok) return here;
  return Object.hasOwn(cruise.settled, id) ? refuse(SETTLED[cruise.settled[id]]) : done;
}
const meeting = (cruise: Cruise, id: string): Meeting | undefined => harbourAt(cruise.seed, cruise.leg).people.find(m => m.id === id);
export const first = (...checks: (() => Done)[]): Done => { for (const check of checks) { const result = check(); if (!result.ok) return result; } return done; };

/** Whether this person can come aboard now, and if not, why. */
export function canHire(cruise: Cruise, id: string): Done {
  return first(() => open(cruise, id), () => {
    const m = meeting(cruise, id);
    if (!m) return refuse('Nobody here by that name');
    if (spaceLeft(cruise) <= 0) return refuse(`No berth free: all ${berths(cruise)} are taken`);
    return purse(cruise, m.fee);
  });
}
/** Whether this wreck's cargo can be taken now. It needs no berth. */
export function canSalvage(cruise: Cruise, id: string): Done {
  return first(() => open(cruise, id), () => meeting(cruise, id)?.stop === 'wreck' ? done : refuse('Nothing to salvage here'));
}
/** Whether this can be bought now. Works for repairs and fittings alike. */
export function canBuy(cruise: Cruise, id: string): Done {
  return first(() => open(cruise, id), () => {
    const offer = harbourAt(cruise.seed, cruise.leg).stops.includes('yard') ? yardOffers(cruise).find(o => o.id === id) : undefined;
    if (!offer) return refuse('Not for sale here');
    if (offer.item === 'chain' && cruise.loadout.ammunition) return refuse('Already aboard');
    if (offer.item && offer.item !== 'chain') { const use = usable(cruise.hull, offer.item); if (use) return refuse(use); }
    return purse(cruise, offer.price);
  });
}
export function canRest(cruise: Cruise): Done {
  return first(() => open(cruise, coveId(cruise.leg)), () => harbourAt(cruise.seed, cruise.leg).stops.includes('cove') ? done : refuse('No quiet water here'));
}

// ---- actions -------------------------------------------------------------------------
/** Takes somebody on: for their fee at a tavern, for nothing off a wreck. */
export function hire(cruise: Cruise, id: string): Done {
  const check = canHire(cruise, id);
  if (!check.ok) return check;
  const { person, fee, stop } = meeting(cruise, id)!;
  cruise.gold -= fee; cruise.settled[id] = 'joined';
  join(cruise, person);
  if (stop === 'wreck') remember(recorder(cruise), person.id, 'rescued');
  note(cruise, stop === 'wreck' ? `Took ${person.name} off the wreck.` : `${person.name} signed on for ${fee} gold.`);
  return done;
}
/** Sends somebody on their way for good. Costs nothing. */
export function decline(cruise: Cruise, id: string): Done {
  const check = first(() => open(cruise, id), () => meeting(cruise, id) ? done : refuse('Nobody here by that name'));
  if (!check.ok) return check;
  cruise.settled[id] = 'declined';
  const { person, stop } = meeting(cruise, id)!;
  note(cruise, stop === 'wreck' ? `Put ${person.name} ashore.` : `Turned ${person.name} down.`);
  return done;
}
/** A wreck's cargo instead of its survivor, who goes ashore. */
export function takeSalvage(cruise: Cruise, id: string): Done {
  const check = canSalvage(cruise, id);
  if (!check.ok) return check;
  const { person, salvage } = meeting(cruise, id)!;
  cruise.gold += salvage; cruise.settled[id] = 'salvage';
  note(cruise, `Worked the wreck for ${salvage} gold. Another boat took ${person.name} in.`);
  return done;
}
function buy(cruise: Cruise, id: string, wanted: (offer: YardOffer) => boolean): Done {
  const check = canBuy(cruise, id);
  if (!check.ok) return check;
  const offer = yardOffers(cruise).find(o => o.id === id)!, { repair: work, item, price } = offer;
  if (!wanted(offer)) return refuse('Not for sale here');
  cruise.gold -= price; cruise.settled[id] = 'bought';
  if (work && 'hull' in work) { cruise.player.hull += work.hull; note(cruise, `Paid ${price} gold for timber: ${work.hull} hull.`); }
  else if (work) { cruise.player.rooms[work.room].health = 100; note(cruise, `Paid ${price} gold to put ${spaceName(asFitted(cruise), work.room)} right.`); }
  else if (item === 'chain') { cruise.loadout.ammunition = 'round'; note(cruise, `Bought chain shot for ${price} gold.`); }
  else { cruise.spares[item!]++; note(cruise, `Bought ${ITEM_NAMES[item!].a} for ${price} gold.`); }
  return done;
}
/** One lot of timber, or one room. */
export const repair = (cruise: Cruise, id: string): Done => buy(cruise, id, o => !!o.repair);
/** A fitting goes into the spares until it is placed. Chain shot goes into the magazine. */
export const buyFitting = (cruise: Cruise, id: string): Done => buy(cruise, id, o => !!o.item);
export function rest(cruise: Cruise): Done {
  const check = canRest(cruise);
  if (!check.ok) return check;
  const { player } = cruise, mend = (r: Room) => { r.health = Math.min(100, r.health + COVE.room); };
  cruise.settled[coveId(cruise.leg)] = 'rested';
  player.hull = Math.min(player.maxHull, player.hull + COVE.hull); player.rooms.forEach(mend);
  for (const p of player.crew) { p.health = Math.min(100, p.health + COVE.health); p.morale = clamp(p.morale + COVE.morale, 0, 100); remember(recorder(cruise), p.id, 'rested'); }
  note(cruise, `Lay a night in quiet water. ${player.crew.some(isHeld) ? 'The crew slept.' : 'Everybody slept.'}`);
  return done;
}
export function canSail(cruise: Cruise): Done {
  return first(() => inHarbour(cruise), () => cruise.player.crew.some(p => !isBound(p)) ? done : refuse('Nobody to sail her'));
}
/** Leaves harbour. Whoever was not taken on stays behind, and the Black Fin is waiting. */
export function setSail(cruise: Cruise): Done {
  const check = canSail(cruise);
  if (!check.ok) return check;
  castOff(cruise);
  cruise.phase = 'sea'; cruise.battle = { id: battleId(cruise, cruise.leg), seed: battleSeed(cruise.seed, cruise.leg) };
  note(cruise, `${waters(cruise.seed, cruise.leg).name}. ${cruise.leg === LEGS ? 'Her flagship is waiting.' : 'Black sails ahead.'}`);
  return done;
}
export const canRefit = inHarbour;
