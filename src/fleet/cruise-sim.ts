/**
 * Whole cruises played without a page (#71), to see what the harbours are worth: which hands a captain can afford and
 * when, and how far they get. It uses only the actions and orders a player has. `scripts/cruise-report.ts` prints it.
 */
import { conscious, occupants } from '../boarding';
import { isBound } from '../captives';
import { allocate, postOf, type Combat, type Pirate } from '../combat';
import { cutLine, helmStatus, setHelm } from '../helm';
import { HULL_PLANS, planDistance, planOf, type HullId } from '../plans';
import { buyFitting, createCruise, hire, repair, rest, setSail, takeSalvage, type Cruise } from './cruise';
import { advance, settle, STEP, toBattle } from './cruise-battle';
import { rivalAt } from './cruise-chart';
import { placeFitting, socketsOf, fittedAt } from './cruise-fittings';
import { harbourView, type OfferView } from './cruise-view';
import { applyOrder } from './orders';

export type PolicyId = 'hire' | 'repair' | 'guns' | 'free' | 'four';
export interface Policy { id: PolicyId; label: string; order: readonly ('hire' | 'repair' | 'gun')[];
  /** Takes survivors aboard. Otherwise it is always the salvage. */
  rescues: boolean }
/** What a captain spends on first. `free` never pays for a hand, and `four` never takes one at any price. */
export const POLICIES: readonly Policy[] = [
  { id: 'hire', label: 'Hire first', order: ['hire', 'repair', 'gun'], rescues: true },
  { id: 'repair', label: 'Repair first', order: ['repair', 'hire', 'gun'], rescues: true },
  { id: 'guns', label: 'Guns first', order: ['gun', 'repair', 'hire'], rescues: true },
  { id: 'free', label: 'Pays nobody', order: ['repair', 'gun'], rescues: true },
  { id: 'four', label: 'Stays at four', order: ['repair', 'gun'], rescues: false },
];

/** One visit: takes the free things, then spends down the policy's list, and fits what was bought. */
export function visit(cruise: Cruise, policy: Policy) {
  const { player } = cruise, offers = () => harbourView(cruise)!.stops.flatMap(s => s.offers).filter(o => o.available);
  for (const o of offers()) if (o.action === 'rest') rest(cruise);
  for (const o of offers()) if (o.salvage && policy.rescues) hire(cruise, o.id);
  // A full ship still has a use for the cargo.
  for (const s of harbourView(cruise)!.stops) for (const o of s.offers) if (o.canSalvage?.available) takeSalvage(cruise, o.id);
  const wants: Record<Policy['order'][number], (o: OfferView) => boolean> = {
    hire: o => o.action === 'hire',
    // The hull is worth mending when a whole lot is gone, a room when it no longer works.
    repair: o => o.action === 'repair' && (o.id.includes(':hull:') ? player.maxHull - player.hull >= 20 : player.rooms[Number(o.id.split(':')[2])].health < 60),
    gun: o => o.id.endsWith(':deckgun') && socketsOf(cruise.hull).some(s => s.takes.includes('deckgun') && !fittedAt(cruise, s.bay)),
  };
  // Timber comes before rooms, whichever lot it is.
  const choose = (want: Policy['order'][number]) => { const from = offers().filter(wants[want]); return from.find(o => o.id.includes(':hull:')) ?? from[0]; };
  for (const want of policy.order) for (let next = choose(want); next; next = choose(want)) {
    if (!(want === 'hire' ? hire : want === 'repair' ? repair : buyFitting)(cruise, next.id).ok) break;
    if (want === 'gun') fitGuns(cruise);
  }
  fitGuns(cruise);
}
function fitGuns(cruise: Cruise) {
  for (const { bay, takes } of socketsOf(cruise.hull)) if (cruise.spares.deckgun && takes.includes('deckgun') && !fittedAt(cruise, bay)) placeFitting(cruise, 'deckgun', bay);
}

const REACT = 10;
/**
 * A steady captain: hold the wheel and the battery, send the nearest spare hands to trouble and answer her plan (#80).
 * That is to hold range against a ship that wants to board, cut her lines, and close in on any other, with as much power
 * in the sails as she has.
 */
function react(c: Combat) {
  const plan = planOf(c.player), battery = HULL_PLANS[c.player.hullClass!].vessel!.watches![1][0];
  const crew = c.player.crew.filter(p => conscious(p) && p.shipId === 'player' && !p.transit), vital = (p: Pirate) => postOf(p) === plan.helm || postOf(p) === battery;
  const boarders = (room: number) => occupants(c, 'player', room).some(p => p.faction === 'enemy' && conscious(p));
  const landing = new Set(c.enemy.crew.filter(p => p.transit && !p.transit.retreat && conscious(p) && ['attachment', 'crossing'].includes(p.transit.phase)).map(() => plan.rail));
  const trouble = plan.spaces.map(s => s.id).filter(id => boarders(id) || landing.has(id) || c.player.rooms[id].fire > .05 || c.player.rooms[id].breach > .05 || c.player.rooms[id].water > .3)
    .sort((a, b) => Number(boarders(b)) - Number(boarders(a)) || a - b);
  const move = (p: Pirate, space: number) => applyOrder(c, [p.id], { kind: 'move', space });
  for (const room of trouble) {
    const fight = boarders(room) || landing.has(room), near = (p: Pirate) => planDistance(plan, p.room, room);
    let need = (fight ? 2 : 1) - crew.filter(p => p.destination === room).length;
    for (const p of crew.filter(p => !trouble.includes(p.destination) && (!vital(p) || boarders(room)) && (!fight || (p.health > 35 && !isBound(p)))).sort((a, b) => Number(vital(a)) - Number(vital(b)) || near(a) - near(b))) {
      if (need-- <= 0) break;
      move(p, room);
    }
  }
  for (const p of crew) if (p.destination !== postOf(p) && !trouble.includes(p.destination)) move(p, postOf(p));
  if (c.player.power.sails < 2 && c.player.power.ward > 1) { allocate(c.player, 'ward', -1); allocate(c.player, 'sails', 1); }
  const order = c.rival!.tactic === 'board' ? 'maintain' : 'close';
  if (c.helm!.orders.player !== order) setHelm(c, order);
  if (helmStatus(c, 'player')!.cuts === 'theirs') cutLine(c, 'player');
}
export const FIGHT_LIMIT = 900;
/** Plays a battle to its end. One that will not finish in `FIGHT_LIMIT` seconds is broken off as a ship getting away. */
export function fight(c: Combat): Combat {
  for (let i = 0; !c.result && i < FIGHT_LIMIT / STEP; i++) { if (i % REACT === 0) react(c); advance(c); }
  if (!c.result) { c.result = 'escaped'; c.helm!.escaped = 'enemy'; }
  return c;
}
/** The quick stand-in: she is beaten and the ship pays in hull for every gun she had that ours did not. Good only for counting money. */
export function standIn(c: Combat): Combat {
  c.player.hull = Math.max(1, c.player.hull - 20 * Math.max(0, c.enemy.guns!.length - 1));
  c.enemy.hull = 0; c.result = 'win';
  return c;
}

export interface LegRecord { leg: number; gold: number; hire: boolean; spent: number; crew: number; hull: number; rival: HullId; result: string; after: number }
export interface CruiseRecord { seed: number; hull: HullId; policy: PolicyId; legs: LegRecord[]; ending: Cruise['ending']; lost: number }
export function playCruise(seed: number, hull: HullId, policy: Policy, play: (c: Combat) => Combat = fight): CruiseRecord {
  const cruise = createCruise(seed, hull), legs: LegRecord[] = [];
  while (cruise.phase !== 'over') {
    const { leg, gold } = cruise, hireable = harbourView(cruise)!.stops.some(s => s.offers.some(o => o.action === 'hire' && o.available));
    visit(cruise, policy);
    const spent = gold - cruise.gold, crew = cruise.player.crew.length, start = cruise.player.hull;
    setSail(cruise);
    const c = play(toBattle(cruise)!);
    settle(cruise, c);
    legs.push({ leg, gold, hire: hireable, spent, crew, hull: start, rival: rivalAt(seed, leg, hull).hull, result: c.result!, after: Math.max(0, Math.round(c.player.hull)) });
  }
  return { seed, hull, policy: policy.id, legs, ending: cruise.ending, lost: cruise.lost.length };
}
