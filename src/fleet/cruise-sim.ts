/**
 * Whole cruises played without a page (#71), to see what the harbours are worth: which hands a captain can afford and
 * when, and how far they get. It uses only the actions and orders a player has. `scripts/cruise-report.ts` prints it.
 */
import { grievance } from '../captives';
import type { Combat } from '../combat';
import type { HullId } from '../plans';
import { captain, noOrders, REACT, type CaptainId, type Habits } from './captains';
import { buyFitting, createCruise, hire, repair, rest, setSail, takeSalvage, type Cruise } from './cruise';
import { advance, settle, STEP, toBattle } from './cruise-battle';
import { ask, heldAboard, hold, ransom, setFree } from './cruise-captives';
import { rivalAt } from './cruise-chart';
import { fittedAt, placeFitting, socketsOf, type Item } from './cruise-fittings';
import { harbourView, type CaptiveView, type OfferView } from './cruise-view';

export type Want = 'hire' | 'skilled' | 'repair' | 'gun' | 'harpoon' | 'oars' | 'chain';
export type PolicyId = 'hire' | 'repair' | 'guns' | 'free' | 'four' | 'small' | 'harpoon' | 'rowing' | 'chain' | 'ask' | 'ransom' | 'worked' | 'kind' | 'lent' | 'kept' | 'free-worked' | 'free-kind' | 'free-lent' | 'free-kept' | 'press' | 'free-ask' | 'free-gun' | 'free-harpoon' | 'free-rowing';
/**
 * What becomes of people who are not free (#78). `ask`: hers are asked to sign on. `ransom`: the dealer is paid to let
 * them go as well. `worked`: up to `hold` are kept and put to work, and changed for others once they would do little.
 * `kind`: kept, and asked for nothing. `lent`: kept for one leg and then set free, to stay if they want to. `kept`: kept
 * and put to work for as long as the voyage lasts, whatever they have against us.
 */
export type Holding = 'ask' | 'ransom' | 'worked' | 'kind' | 'lent' | 'kept';
export interface Policy { id: PolicyId; label: string; order: readonly Want[];
  /** Takes survivors aboard. Otherwise it is always the salvage. */
  rescues: boolean | 'skilled';
  /** Takes nobody else on once this many are aboard. */
  cap?: number;
  holding?: Holding; hold?: number }
/** What a captain spends on first. `free` never pays for a hand, and `four` never takes one at any price. */
export const POLICIES: readonly Policy[] = [
  { id: 'hire', label: 'Hire first', order: ['hire', 'repair', 'gun'], rescues: true },
  { id: 'repair', label: 'Repair first', order: ['repair', 'hire', 'gun'], rescues: true },
  { id: 'guns', label: 'Guns first', order: ['gun', 'repair', 'hire'], rescues: true },
  { id: 'free', label: 'Pays nobody', order: ['repair', 'gun'], rescues: true },
  { id: 'four', label: 'Stays at four', order: ['repair', 'gun'], rescues: false },
];
/** The captains of the balance report (#81), beside those above. */
export const MORE_POLICIES: readonly Policy[] = [
  { id: 'small', label: 'Six at most, specialists', order: ['skilled', 'repair', 'gun'], rescues: 'skilled', cap: 6 },
  { id: 'harpoon', label: 'Harpoon first', order: ['harpoon', 'hire', 'repair'], rescues: true },
  { id: 'rowing', label: 'Benches first', order: ['oars', 'hire', 'repair', 'gun'], rescues: true },
  { id: 'chain', label: 'Chain shot first', order: ['chain', 'hire', 'repair', 'gun'], rescues: true },
  { id: 'ask', label: 'Hires, asks hers', order: ['hire', 'repair', 'gun'], rescues: true, holding: 'ask' },
  { id: 'ransom', label: 'Hires, pays for freedom', order: ['hire', 'repair', 'gun'], rescues: true, holding: 'ransom' },
  { id: 'worked', label: 'Hires, works captives', order: ['hire', 'repair', 'gun'], rescues: true, holding: 'worked', hold: 2 },
  { id: 'kind', label: 'Hires, holds kindly', order: ['hire', 'repair', 'gun'], rescues: true, holding: 'kind', hold: 2 },
  { id: 'lent', label: 'Hires, holds one leg', order: ['hire', 'repair', 'gun'], rescues: true, holding: 'lent', hold: 2 },
  { id: 'free-worked', label: 'Pays nobody, works captives', order: ['repair', 'gun'], rescues: true, holding: 'worked', hold: 4 },
  { id: 'free-kind', label: 'Pays nobody, holds kindly', order: ['repair', 'gun'], rescues: true, holding: 'kind', hold: 4 },
  { id: 'free-lent', label: 'Pays nobody, holds one leg', order: ['repair', 'gun'], rescues: true, holding: 'lent', hold: 4 },
  { id: 'kept', label: 'Hires, never lets captives go', order: ['hire', 'repair', 'gun'], rescues: true, holding: 'kept', hold: 4 },
  { id: 'free-kept', label: 'Pays nobody, never lets captives go', order: ['repair', 'gun'], rescues: true, holding: 'kept', hold: 4 },
  { id: 'press', label: 'Pays nobody, holds everybody', order: ['repair', 'gun'], rescues: true, holding: 'kept', hold: Infinity },
  { id: 'free-ask', label: 'Pays only hers who say yes', order: ['repair', 'gun'], rescues: true, holding: 'ask' },
  { id: 'free-gun', label: 'Pays nobody, guns first', order: ['gun', 'repair'], rescues: true },
  { id: 'free-harpoon', label: 'Pays nobody, harpoon first', order: ['harpoon', 'repair', 'gun'], rescues: true },
  { id: 'free-rowing', label: 'Pays nobody, benches first', order: ['oars', 'repair', 'gun'], rescues: true },
];
/** What a captain asks of people held aboard, once at sea. */
export const habitsOf = (policy: Policy, answers?: Habits['answers']): Habits => ({ captives: policy.holding === 'kind' ? 'rest' : 'work', ...(answers ? { answers } : {}) });
/** Told after every change in harbour what was done, to which offer or person, and the price that was asked. */
export type Watch = (what: 'rest' | 'hire' | 'salvage' | 'repair' | 'fitting' | 'place' | 'ask' | 'ransom' | 'hold' | 'free', id: string, price: number) => void;

/** With this much against us somebody held does too little to be worth their berth to whoever only counts their work. */
const SPENT = 55;
/** One visit: takes the free things, then spends down the policy's list, and fits what was bought. */
export function visit(cruise: Cruise, policy: Policy, watch: Watch = () => {}) {
  const { hull } = cruise, offers = () => harbourView(cruise)!.stops.flatMap(s => s.offers).filter(o => o.available), room = () => cruise.player.crew.length < (policy.cap ?? Infinity);
  const did = (done: { ok: boolean }, ...told: Parameters<Watch>) => { if (done.ok) watch(...told); return done.ok; };
  const { captives } = harbourView(cruise)!, { holding, hold: most = 0 } = policy;
  for (const o of offers()) if (o.action === 'rest') did(rest(cruise), 'rest', o.id, 0);
  for (const o of offers()) if (o.salvage && room() && (policy.rescues === 'skilled' ? o.person!.trait !== 'None' : policy.rescues)) did(hire(cruise, o.id), 'hire', o.id, 0);
  // A full ship still has a use for the cargo.
  for (const s of harbourView(cruise)!.stops) for (const o of s.offers) if (o.canSalvage?.available) did(takeSalvage(cruise, o.id), 'salvage', o.id, -o.salvage!);
  for (const p of heldAboard(cruise)) if (holding === 'lent' || (holding === 'worked' && grievance(p.captivity!.story) >= SPENT)) did(setFree(cruise, p.id), 'free', p.id, 0);
  const price = (v: CaptiveView, id: string) => v.choices.find(x => x.id === id)!.cost;
  if (holding === 'ask' || holding === 'ransom') for (const v of captives.survivors) if (room()) { const aboard = cruise.player.crew.length, told = ask(cruise, v.id); did(told, 'ask', v.id, cruise.player.crew.length > aboard ? price(v, 'ask') : 0); }
  if (holding === 'ransom') for (const v of captives.dealer) did(ransom(cruise, v.id), 'ransom', v.id, price(v, 'ransom'));
  const mount = (item: Item) => !cruise.spares[item] && socketsOf(hull).some(s => s.takes.includes(item) && !fittedAt(cruise, s.bay));
  const wants: Record<Want, (o: OfferView) => boolean> = {
    hire: o => o.action === 'hire' && room(),
    skilled: o => o.action === 'hire' && room() && o.person!.trait !== 'None',
    // The hull is worth mending when a whole lot is gone, a room when it no longer works.
    repair: o => o.action === 'repair' && (o.id.includes(':hull:') ? cruise.player.maxHull - cruise.player.hull >= 20 : cruise.player.rooms[Number(o.id.split(':')[2])].health < 60),
    gun: o => o.id.endsWith(':deckgun') && mount('deckgun'), harpoon: o => o.id.endsWith(':harpoon') && mount('harpoon'), oars: o => o.id.endsWith(':oars') && mount('oars'), chain: o => o.id.endsWith(':chain'),
  };
  // Timber comes before rooms, whichever lot it is.
  const choose = (want: Want) => { const from = offers().filter(wants[want]); return from.find(o => o.id.includes(':hull:')) ?? from[0]; };
  for (const want of policy.order) for (let next = choose(want); next; next = choose(want)) {
    const what = next.action === 'hire' ? 'hire' : want === 'repair' ? 'repair' : 'fitting';
    if (!did((what === 'hire' ? hire : what === 'repair' ? repair : buyFitting)(cruise, next.id), what, next.id, next.cost)) break;
    if (what === 'fitting') fitOut(cruise, watch);
  }
  fitOut(cruise, watch);
  if (holding && holding !== 'ask' && holding !== 'ransom') for (const v of [...captives.survivors, ...captives.dealer]) if (heldAboard(cruise).length < most) did(hold(cruise, v.id), 'hold', v.id, v.from === 'dealer' ? price(v, 'hold') : 0);
}
const ITEMS_FIRST = ['harpoon', 'oars', 'deckgun'] as const;
function fitOut(cruise: Cruise, watch: Watch) {
  for (const item of ITEMS_FIRST) for (const { bay, takes } of socketsOf(cruise.hull)) if (cruise.spares[item] && takes.includes(item) && !fittedAt(cruise, bay) && placeFitting(cruise, item, bay).ok) watch('place', String(bay), 0);
}

export const FIGHT_LIMIT = 900;
/** Plays a battle to its end under one of the scripted captains (`captains.ts`), the one who answers her plan unless told otherwise. One that will not finish in `FIGHT_LIMIT` seconds is broken off as a ship getting away. */
export function fight(c: Combat, id: CaptainId = 'answer', habits?: Habits): Combat {
  const steady = captain(id, habits), orders = noOrders();
  for (let i = 0; !c.result && i < FIGHT_LIMIT / STEP; i++) { if (i % REACT === 0) steady.react(c, orders); advance(c); }
  if (!c.result) { c.result = 'escaped'; c.helm!.escaped = 'enemy'; }
  return c;
}
/** The quick stand-in: she is beaten and the ship pays in hull for every gun she had that ours did not. Good only for counting money. */
export function standIn(c: Combat): Combat {
  c.player.hull = Math.max(1, c.player.hull - 20 * Math.max(0, c.enemy.guns!.length - 1));
  c.enemy.hull = 0; c.result = 'win';
  return c;
}

export interface LegRecord { leg: number; gold: number; hire: boolean; /** Somebody with a craft could be paid for. */ skilled: boolean; spent: number; crew: number; hull: number; rival: HullId; result: string; after: number }
export interface CruiseRecord { seed: number; hull: HullId; policy: PolicyId; legs: LegRecord[]; ending: Cruise['ending']; lost: number; /** As it stood when it was over. */ cruise: Cruise }
/** `cruise` may be one that is already under way, in harbour. */
export function playCruise(seed: number, hull: HullId, policy: Policy, play: (c: Combat) => Combat = fight, watch?: Watch, cruise = createCruise(seed, hull)): CruiseRecord {
  const legs: LegRecord[] = [];
  while (cruise.phase !== 'over') {
    const { leg, gold } = cruise, people = harbourView(cruise)!.stops.flatMap(s => s.offers).filter(o => o.action === 'hire' && o.available);
    visit(cruise, policy, watch);
    const spent = gold - cruise.gold, crew = cruise.player.crew.length, start = cruise.player.hull;
    setSail(cruise);
    const c = play(toBattle(cruise)!);
    settle(cruise, c);
    legs.push({ leg, gold, hire: people.length > 0, skilled: people.some(o => o.cost > 0 && o.person!.trait !== 'None'), spent, crew, hull: start, rival: rivalAt(seed, leg, hull).hull, result: c.result!, after: Math.max(0, Math.round(c.player.hull)) });
  }
  return { seed, hull, policy: policy.id, legs, ending: cruise.ending, lost: cruise.lost.length, cruise };
}
