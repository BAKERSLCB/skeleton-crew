/**
 * Rowing on the fleet's hulls (#77). A bank is a bay of the hold with benches and two oars. It moves the ship only while
 * people really row there: on their feet at a seat, with no fight, fire, leak or urgent repair to see to. What they
 * make is thrust, added in `helm.ts` to what the sails make, so somebody still has to steer.
 *
 * `Ship.oars` says which banks are fitted. A bank without oars is an empty space: no seats, no duty and no thrust.
 * Everything here is a pure read except `tire`.
 */
import { conscious, engaged, occupants, stationary, type ShipId } from './boarding';
import { paceOf } from './captives';
import { moraleRate, stationHands, type Combat, type Pirate, type Ship } from './combat';
import { DUTY, taskOf } from './duty';
import { FULL_SPEED, helmsman, pulling, sailThrust } from './helm';
import { arrivalSeconds } from './movement';
import { isRebel } from './revolt';
import { HULL_PLANS, kindAt, planOf, spaceName, type HullId, type OarFit } from './plans';

export const OARS = {
  /** What fresh hands on every bench this hull was built for make, against full sails. */
  full: .4,
  /** What each further bank adds, against the one before it: the oars get in each other's water. */
  next: .6,
  /** Seconds of rowing that wear a fresh pirate out, and seconds of anything else that put them right again. */
  tire: 60, rest: 40,
  /** What somebody worn out still pulls. */
  worn: .4,
  /** Fatigue worth telling the captain about, and when it is as good as complete. */
  tired: .35, spent: .85,
} as const;

// ---- where -------------------------------------------------------------------------
/** The rowing banks a hull was built for, and why there are none on a hull without. */
export function oarSpace(hull: HullId): { bays: readonly number[]; text: string } {
  const { banks, vessel, rows, spaces } = HULL_PLANS[hull], hold = rows.at(-1)!.map(id => spaces[id].name), n = banks.length;
  return { bays: banks, text: n ? `${vessel!.name} has room for ${n === 1 ? 'one rowing bank' : `${n} rowing banks`} in the hold.`
    : `${vessel!.name} has no room for rowing benches: ${hold.slice(0, -1).join(', ')} and ${hold.at(-1)} fill her lowest deck.` };
}
/** Which banks have oars now, every bank listed. It is the `oars` of a `Look`. */
export const oarFit = (ship: Ship): OarFit => Object.fromEntries(planOf(ship).banks.map(bay => [bay, kindAt(ship, bay) === 'oars']));
const fittedBanks = (ship: Ship) => planOf(ship).banks.filter(bay => kindAt(ship, bay) === 'oars');

/** What these banks would make with fresh hands on every bench, against full sails: 0 to 1. For a yard or an offer. */
export function oarPromise(hull: HullId, oars?: OarFit): number {
  const { banks } = HULL_PLANS[hull], n = oars ? banks.filter(bay => oars[bay]).length : banks.length;
  return n ? OARS.full * weigh(n) / weigh(banks.length) : 0;
}
/** One bank counts 1, two count 1.6. */
const weigh = (n: number) => Array.from({ length: n }, (_, i) => OARS.next ** i).reduce((a, b) => a + b, 0);

// ---- who and how much --------------------------------------------------------------
/** The people rowing, or ready to, in one bank: those with first claim to its seats who have nothing more urgent to do. */
export const rowersAt = (c: Combat, side: ShipId, bay: number, fighting?: Set<Pirate>): Pirate[] =>
  kindAt(c[side], bay) !== 'oars' || c.boarding.capture[side][bay].captured ? []
    : stationHands(c, side, bay).slice(0, DUTY.seats).filter(p => taskOf(c, p, fighting) === 'work');
/** Everyone rowing on this ship, or ready to, bank by bank. Whether they have a reason to pull now is `pulling` in `helm.ts`. */
export const rowers = (c: Combat, side: ShipId, fighting?: Set<Pirate>): Pirate[] => planOf(c[side]).banks.flatMap(bay => rowersAt(c, side, bay, fighting));
/** 0 to 1: how hard this pirate pulls. Tired people pull less, low spirits slow this like any other work, and nobody held gives it their all. */
export const pullOf = (p: Pirate) => (1 - (1 - OARS.worn) * (p.fatigue ?? 0)) * moraleRate(p) * paceOf(p);

/** Units a second each fitted bank makes. The best of them counts in full and every further one for less. */
function bankThrusts(c: Combat, side: ShipId, fighting?: Set<Pirate>): Map<number, number> {
  const ship = c[side], { banks } = planOf(ship), every = weigh(banks.length);
  const efforts = fittedBanks(ship).map((bay): [number, number] => {
    const r = ship.rooms[bay], pull = rowersAt(c, side, bay, fighting).reduce((sum, p) => sum + pullOf(p), 0) / DUTY.seats;
    return [bay, pull * r.health / 100 * (1 - r.water * .65)];
  }).sort((a, b) => b[1] - a[1] || a[0] - b[0]);
  return new Map(efforts.map(([bay, effort], i) => [bay, FULL_SPEED * OARS.full * effort * OARS.next ** i / every]));
}
/** Units a second her oars can make with the people at them now. `oars` in `helm.ts` adds it to the sails. */
export function rowing(c: Combat, side: ShipId, fighting?: Set<Pirate>): number {
  let sum = 0;
  if (planOf(c[side]).banks.length) for (const thrust of bankThrusts(c, side, fighting).values()) sum += thrust;
  return sum;
}
/** One step of effort or rest for this ship's whole crew. `rowed`: the helm had a use for the oars. Being tired hurts nobody. */
export function tire(c: Combat, side: ShipId, dt: number, rowed: boolean, fighting: Set<Pirate>) {
  const busy = new Set(rowed ? rowers(c, side, fighting) : []);
  for (const p of c[side].crew) {
    const tired = Math.min(1, (p.fatigue ?? 0) + (busy.has(p) ? dt / OARS.tire : -dt / OARS.rest));
    if (tired > 1e-9) p.fatigue = tired; else delete p.fatigue;
  }
}

// ---- what the captain reads --------------------------------------------------------
const percent = (n: number) => `${Math.round(n * 100)}%`;
/** "tired: rows at 64%", or null for anyone fresh enough. */
export function tiredText(p: Pirate): string | null {
  const tired = p.fatigue ?? 0;
  return tired < OARS.tired ? null : `${tired < OARS.spent ? 'tired' : 'worn out'}: rows at ${percent((1 - (1 - OARS.worn) * tired) * paceOf(p))}`;
}
/** One line for the helm: who is pulling with her, or that nobody is when there is nothing else to move her. */
export function oarNote(c: Combat, side: ShipId): string | null {
  if (c.result || !fittedBanks(c[side]).length) return null;
  const n = rowers(c, side).length, alone = sailThrust(c, side) <= 0;
  if (!n) return alone ? 'Nobody is at the oars' : null;
  return pulling(c, side) ? `${n} ${n > 1 ? 'are' : 'is'} rowing${alone ? ', with no help from the sails' : ''}` : null;
}
export type OarProblemKind = 'unfitted' | 'captured' | 'fighting' | 'broken' | 'busy' | 'empty' | 'short' | 'damaged' | 'flooded' | 'tired';
export interface OarProblem { kind: OarProblemKind; text: string }
export interface Rower { id: string; name: string;
  /** 0 fresh, 1 worn out. */
  fatigue: number }
export interface OarBank {
  bay: number; name: string; fitted: boolean;
  /** Places at the oars: 0 where none are fitted. */
  seats: number;
  /** Those at a seat with nothing more urgent to do. Only these count. */
  rowers: Rower[];
  /** Standing by because both seats are taken, and walking here now. */
  waiting: Rower[]; coming: (Rower & { seconds: number })[];
  /** Units a second. The best bank counts in full, a second one for less. */
  thrust: number;
  /** The oars are really moving now, so they may be drawn moving. */
  pulling: boolean;
  /** What keeps this bank from its best, most basic first. */
  problems: OarProblem[];
}
export interface OarReport { banks: OarBank[];
  /** Units a second, with somebody steering. */
  thrust: number;
  /** The same against full sails, 0 to 1. */
  share: number;
  /** The helm has a use for the oars now and somebody is at them. */
  pulling: boolean;
  text: string }
const CHORES: Partial<Record<string, string>> = { fire: 'fighting a fire', breach: 'sealing a breach', bail: 'bailing', repair: 'mending the benches' };
const person = ({ id, name, fatigue = 0 }: Pirate): Rower => ({ id, name, fatigue });

function bankProblems(c: Combat, side: ShipId, bay: number, seated: Pirate[]): OarProblem[] {
  const ship = c[side], r = ship.rooms[bay], name = spaceName(ship, bay), problems: OarProblem[] = [];
  const add = (kind: OarProblemKind, text: string) => { problems.push({ kind, text }); };
  if (kindAt(ship, bay) !== 'oars') { add('unfitted', 'No oars are fitted here'); return problems; }
  const here = occupants(c, side, bay).filter(p => conscious(p)), own = here.filter(p => p.faction === side && stationary(p));
  const rebel = here.find(p => isRebel(c, p));
  if (rebel) { add('captured', `${rebel.name} keeps us from ${name}`); return problems; }
  if (c.boarding.capture[side][bay].captured) { add('captured', `${name} is captured`); return problems; }
  if (here.some(p => p.faction !== side)) { add('fighting', own.some(p => engaged(c, p)) ? `There is a fight at ${name}` : `A boarder is at ${name}`); return problems; }
  if (r.health < DUTY.broken) add('broken', `${name} is broken: mend it to half first`);
  if (!seated.length) {
    const busy = own.find(p => CHORES[taskOf(c, p) ?? '']);
    if (busy) add('busy', `${busy.name} is ${CHORES[taskOf(c, busy)!]} at ${name}`);
    else add('empty', own.length ? `${own[0].name} is leaving ${name} to board` : `Nobody is at ${name}`);
  } else if (seated.length < DUTY.seats) add('short', `One seat is empty at ${name}`);
  if (r.health >= DUTY.broken && r.health < 99.5) add('damaged', `${name} is damaged: ${percent(r.health / 100)} left`);
  if (r.water >= .005) add('flooded', `${name} is ${percent(r.water)} flooded`);
  for (const p of seated) { const tired = tiredText(p); if (tired) add('tired', `${p.name} is ${tired}`); }
  return problems;
}
/** One plain account of either ship's oars. Null on the voyage. */
export function oarReport(c: Combat, side: ShipId): OarReport | null {
  const ship = c[side];
  if (!ship.hullClass) return null;
  const plan = planOf(ship), thrusts = bankThrusts(c, side), use = pulling(c, side), thrust = rowing(c, side), share = thrust / FULL_SPEED;
  const banks = plan.banks.map((bay): OarBank => {
    const fitted = kindAt(ship, bay) === 'oars', seated = rowersAt(c, side, bay), made = thrusts.get(bay) ?? 0;
    const bound = fitted ? ship.crew.filter(p => conscious(p) && p.shipId === side && !p.transit && p.travel > 0 && p.destination === bay) : [];
    return {
      bay, name: spaceName(ship, bay), fitted, seats: fitted ? DUTY.seats : 0, rowers: seated.map(person), waiting: fitted ? stationHands(c, side, bay).slice(DUTY.seats).map(person) : [],
      coming: bound.map(p => ({ ...person(p), seconds: arrivalSeconds(ship.rooms, p, plan) })), thrust: made, pulling: use && made > 0, problems: c.result ? [] : bankProblems(c, side, bay, seated),
    };
  });
  const seats = banks.reduce((sum, b) => sum + b.seats, 0), n = banks.reduce((sum, b) => sum + b.rowers.length, 0), whose = side === 'player' ? 'Our' : 'Enemy';
  const head = !banks.length ? oarSpace(ship.hullClass).text : !seats ? `${side === 'player' ? 'We have' : 'They have'} no oars fitted.`
    : c.result ? 'The battle is over.' : !n ? `${whose} oars are idle: nobody is rowing.`
    : `${whose} oars ${use ? 'make' : 'could make'} ${percent(share)} of full sail with ${n} of ${seats} seats taken.${use ? '' : !helmsman(c, side) ? ' Nobody is steering, so rowing moves nothing.' : ' The rowers rest: there is nothing to pull against.'}`;
  const told = seats && !c.result ? banks.flatMap(b => b.problems.filter(p => p.kind !== 'unfitted' && (n || p.kind !== 'empty')).map(p => `${p.text}.`)) : [];
  return { banks, thrust, share, pulling: use && n > 0, text: [head, ...told].join(' ') };
}
