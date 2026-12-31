/**
 * The course of a fleet cruise (#71), read from its seed alone: six waters, the harbour before each, who can be
 * met there and which Black Fin is waiting. Nothing here looks at how the cruise is going, so a reload or a
 * different captain finds the same people in the same places. Repairs are the exception: `cruise.ts` offers those
 * from the state of the ship.
 */
import { seeded, type Rng, type Trait } from '../combat';
import type { HullId } from '../plans';
import { visitSeed } from '../run';

/** Every leg is one harbour, then one battle. */
export const LEGS = 6;
export type StopKind = 'tavern' | 'wreck' | 'yard' | 'cove';
/** Somebody to be met. Their id, name and trait never change, so they can only ever be aboard once. */
export interface Stranger { id: string; name: string; trait: Trait; health: number; morale: number; line: string }
/** One thing to settle, once. A tavern asks a fee; a wreck gives the survivor or the salvage, not both. */
export interface Meeting { id: string; stop: 'tavern' | 'wreck'; person: Stranger; fee: number; salvage: number }
export interface Harbour { name: string; stops: StopKind[]; people: Meeting[] }
export interface Rival { hull: HullId; crew: number; flagship: boolean;
  /** Her best gun crews are aboard: they load faster and hit harder. The engine calls this `ghost`, after the voyage's last ship. */
  gunners: boolean }

const WATERS = [
  ['Tollbell Shallows', 'A bell rings under the keel, and nobody has hung one there.'],
  ['Widow’s Reach', 'Lamps burn in windows where there is no shore.'],
  ['The Salt Stair', 'The swell climbs in steps, and something has worn them smooth.'],
  ['Gallows Sound', 'The gulls here have learned to say names.'],
  ['The Quiet Mile', 'No wind, no birds. The sails fill anyway.'],
  ['Drowned Orchard', 'Branches scrape the hull from below. Some still bear fruit.'],
  ['Lantern Deep', 'Lights move under the water, keeping pace.'],
  ['The Ferryman’s Cut', 'A boatman watches us pass and writes something down.'],
  ['Cold Harbour Bar', 'The fog smells of somebody else’s supper.'],
] as const;
const FLAGSHIP_WATERS = ['The Black Fin’s Lair', 'Every wreck she ever made is anchored here, waiting to watch.'] as const;
const HARBOURS = ['Lantern Cay', 'Saint Elmo’s Rest', 'Pilchard Steps', 'The Tarry Cat', 'The Broken Oar', 'Candle Wharf', 'Mourning Quay', 'Lowtide', 'Ropewalk', 'Penny Hythe'] as const;

/** None of these is a name already aboard, and no cruise can use one twice. The harbours deal out 24; whoever a dealer holds has one of the rest (#78). */
export const NAMES = ['Flint', 'Ash', 'Reef', 'Pike', 'Mara', 'Wren', 'Tansy', 'Briar', 'Ada', 'Bo', 'Cove', 'Dax', 'Etta', 'Fox', 'Gale', 'Ivy', 'Lark', 'Moss', 'Hettie', 'Idris', 'Jago', 'Oona', 'Pearl', 'Quin', 'Sal', 'Tess', 'Una', 'Wolf', 'Zeke'];
const LINES: Record<Trait, readonly string[]> = {
  Gunner: ['Can tell you the range by the smell of the smoke.', 'Lost two fingers to a cannon and does not hold it against her.', 'Counts under the breath between shots. Always reaches the same number.'],
  Mender: ['Carries a mallet everywhere, weddings included.', 'Says a ship tells you where it hurts, if you are polite.', 'Once kept a hull afloat for nine days with bedsheets and tar.'],
  'Witch-touched': ['Candles lean towards this one.', 'Casts no reflection in still water, and would rather you did not mention it.', 'Hums a tune the drowned seem to know.'],
  None: ['Wants to see anywhere that is not here.', 'Owes money in this port and the next.', 'Has never been to sea, and says so.', 'Walked off a merchantman and will not say which.', 'Good company, by their own account.'],
  Cutthroat: [], // Only the voyage's second crew has one (#34). Empty and last, so it draws no lots here.
};
const SURVIVORS = ['Was singing to keep awake when we found the raft.', 'Would not let go of the mast until we asked twice.', 'Says the Black Fin did it, and would like to see her again.', 'Has been bailing a sinking boat with a hat.', 'Asked for water, then for work.'] as const;

/** A fee in gold: what they can do, less something for being hurt. */
export const FEE = { hand: 18, skilled: 30, perHurt: .2 } as const;

const stream = (seed: number, what: string): Rng => seeded(visitSeed(seed, `cruise:${what}`));
const pick = <T>(rng: Rng, from: readonly T[]): T => from[Math.floor(rng() * from.length)];
const between = (rng: Rng, low: number, high: number) => low + Math.floor(rng() * (high - low + 1));
function shuffled<T>(rng: Rng, from: readonly T[]): T[] {
  const all = [...from];
  for (let i = all.length - 1; i > 0; i--) { const j = Math.floor(rng() * (i + 1)); [all[i], all[j]] = [all[j], all[i]]; }
  return all;
}

export const waters = (seed: number, leg: number): { name: string; text: string } => {
  const [name, text] = leg === LEGS ? FLAGSHIP_WATERS : shuffled(stream(seed, 'waters'), WATERS)[leg - 1];
  return { name, text };
};
type Ladder = readonly (readonly (readonly [hull: HullId, low: number, high: number])[])[];
/** She comes back bigger. Four can beat her on the first two legs; after that every gun and every repair wants another pair of hands. One rung for each leg before the last. */
const RIVALS: Ladder = [
  [['sloop', 2, 3], ['brigantine', 2, 3]],
  [['sloop', 4, 4], ['brigantine', 4, 5]],
  [['brigantine', 6, 6], ['frigate', 4, 5]],
  [['frigate', 6, 8]],
  [['frigate', 9, 10], ['galleon', 8, 10]],
];
/** The Kestrel has one gun and no ward, and can never carry more than eight. She meets each size a leg later. */
const SMALL_RIVALS: Ladder = [
  [['sloop', 2, 3], ['brigantine', 2, 3]],
  [['sloop', 4, 4], ['brigantine', 4, 4]],
  [['brigantine', 4, 6]],
  [['brigantine', 6, 6], ['frigate', 4, 4]],
  [['frigate', 5, 5]],
];
/** The last fight is the same on every seed. Each was picked so that a full crew on that hull usually wins and four usually do not. */
const FLAGSHIPS: Readonly<Record<HullId, Omit<Rival, 'flagship'>>> = {
  sloop: { hull: 'galleon', crew: 10, gunners: false },
  brigantine: { hull: 'frigate', crew: 14, gunners: true },
  frigate: { hull: 'frigate', crew: 14, gunners: true },
  galleon: { hull: 'galleon', crew: 14, gunners: true },
};
export function rivalAt(seed: number, leg: number, against: HullId): Rival {
  if (leg === LEGS) return { ...FLAGSHIPS[against], flagship: true };
  const rng = stream(seed, `rival:${leg}`), [hull, low, high] = pick(rng, (against === 'sloop' ? SMALL_RIVALS : RIVALS)[leg - 1]);
  return { hull, crew: between(rng, low, high), flagship: false, gunners: false };
}
/** Names one battle of one cruise. The start keeps a checkpoint of an abandoned cruise out of a new one with the same seed. */
export const battleId = ({ seed, start }: { seed: number; start: number }, leg: number) => `${seed}.${start}:${leg}:battle`;
/** The dice of a battle come from the seed alone. */
export const battleSeed = (seed: number, leg: number) => visitSeed(seed, `${seed}:${leg}:battle`);

/** Each leg has room for this many strangers, so names can be dealt out once for the whole cruise. */
const STRANGERS = 4;
export const strangerId = (name: string) => `recruit-${name.toLowerCase()}`;
/**
 * Two or three stops. One always has people and one can always do something for the ship. A wreck comes at least every
 * second leg, so a captain with no money still meets somebody. The first harbour has a tavern with somebody cheap in it,
 * and from the fourth leg, when she starts to hurt, there is always a yard.
 */
export function harbourAt(seed: number, leg: number): Harbour {
  const rng = stream(seed, `harbour:${leg}`), odd = seed & 1;
  const wreck = leg % 2 === odd || rng() < .3, tavern = leg === 1 || !wreck || rng() < .7;
  // Nobody needs a rest before the first battle.
  const yard = leg === 1 || leg >= 4 || rng() < .6, cove = !yard || (!(wreck && tavern) && leg > 1 && rng() < .5);
  const stops = ([['tavern', tavern], ['wreck', wreck], ['yard', yard], ['cove', cove]] as [StopKind, boolean][]).filter(([, open]) => open).map(([kind]) => kind);
  const names = shuffled(stream(seed, 'names'), NAMES).slice((leg - 1) * STRANGERS, leg * STRANGERS), people: Meeting[] = [];
  const traits = shuffled(rng, ['Gunner', 'Mender', 'Witch-touched', 'None', 'None'] as Trait[]);
  if (tavern) {
    const count = between(rng, 2, STRANGERS - 1), said = Object.fromEntries(Object.entries(LINES).map(([trait, lines]) => [trait, shuffled(rng, lines)])) as Record<Trait, string[]>;
    for (let i = 0; i < count; i++) {
      // At the first harbour the opening gold is enough for the first person there.
      const trait = leg === 1 && i === 0 ? 'None' : traits[i], health = between(rng, 14, 20) * 5;
      const fee = Math.round((trait === 'None' ? FEE.hand : FEE.skilled) + between(rng, -2, 4) - (100 - health) * FEE.perHurt);
      people.push({ id: `${leg}:tavern:${i}`, stop: 'tavern', fee, salvage: 0, person: { id: strangerId(names[i]), name: names[i], trait, health, morale: between(rng, 12, 16) * 5, line: said[trait].pop()! } });
    }
  }
  if (wreck) {
    const name = names[STRANGERS - 1];
    people.push({ id: `${leg}:wreck`, stop: 'wreck', fee: 0, salvage: 15 + between(rng, 0, 3) * 5, person: { id: strangerId(name), name, trait: traits[STRANGERS - 1], health: between(rng, 5, 9) * 5, morale: between(rng, 9, 13) * 5, line: pick(rng, SURVIVORS) } });
  }
  return { name: shuffled(stream(seed, 'harbours'), HARBOURS)[leg - 1], stops, people };
}

// ---- people held by others, and hers (#78) -------------------------------------------
/** Hers. Every one of them has a name no other ship of hers uses in the same cruise, so whoever is pulled out of the water is somebody. */
export const HER_NAMES = ['Wake', 'Keel', 'Brine', 'Wraith', 'Gull', 'Rust', 'Shoal', 'Murk', 'Spar', 'Cinder', 'Tar', 'Grime', 'Hagg', 'Sump', 'Barnaby', 'Corrie', 'Drust', 'Elspet', 'Fenn', 'Garrick', 'Hobb', 'Isolde', 'Jory', 'Kerra',
  'Linnet', 'Morwen', 'Nance', 'Orrin', 'Petrok', 'Rafe', 'Senara', 'Tamsin', 'Ustick', 'Verity', 'Wilmot', 'Yestin', 'Zennor', 'Amice', 'Brannoc', 'Clemo', 'Digory', 'Eseld', 'Faith', 'Gawen', 'Hester', 'Inigo', 'Jenifer', 'Kitto', 'Lowena', 'Mabyn'] as const;
/** The most she ever brings on each leg, so that no two of her ships draw on the same names. */
const HER_CREWS = [...RIVALS.map(rung => Math.max(...rung.map(([, , high]) => high))), Math.max(...Object.values(FLAGSHIPS).map(r => r.crew))];
export const herNames = (seed: number, leg: number): string[] => {
  const from = HER_CREWS.slice(0, leg - 1).reduce((a, b) => a + b, 0);
  return shuffled(stream(seed, 'hers'), HER_NAMES).slice(from, from + HER_CREWS[leg - 1]);
};
const HERS = ['Was pressed off a fishing boat and never asked.', 'Took her coin to feed three at home.', 'Sailed with her for two years and slept badly for both.', 'Was a cooper before this, and would be again.', 'Says the Black Fin never told them who they were firing at.',
  'Ran away to sea and regrets the ship, not the sea.', 'Has a sister in Penny Hythe who thinks they are dead.', 'Kept her pumps going to the end.', 'Asks who else got off.', 'Was born aboard her and has never had another home.'] as const;
/** One of the people who fought us on this leg. Everything but their health is settled by the seed. */
export function herHand(seed: number, leg: number, index: number): Omit<Stranger, 'health'> {
  const rng = stream(seed, `hand:${leg}:${index}`);
  return { id: `fin-${leg}-${index}`, name: herNames(seed, leg)[index], trait: 'None', morale: between(rng, 7, 10) * 5, line: shuffled(stream(seed, `hands:${leg}`), HERS)[index % HERS.length] };
}
/** Somebody a dealer holds, and what the dealer wants for them. */
export interface DealerPerson { id: string; person: Stranger; price: number }
const PASTS: Record<Trait, readonly string[]> = {
  None: ['Mended nets at Lowtide until the bailiffs came for a dead father’s debt.', 'Was taken off a ferry, four months ago. Knows the date.', 'Taught children their letters. Asks everybody for news of the school.', 'Signed a paper that said something else than was read out.'],
  Gunner: ['Served six years on a fort’s guns and was sold when the fort was.'],
  Mender: ['Built boats at Ropewalk. The dealer has the tools as well, and is selling them separately.'],
  'Witch-touched': ['Was handed over by the neighbours after a bad harvest.'], Cutthroat: [],
};
/** More than a hand asks to sign on, always. */
export const DEALER = { first: 2, last: 5, people: 2, low: 26, high: 32, skilled: 10 } as const;
/** At one or two harbours of a cruise a dealer holds people. The rest of what is there does not change. */
export function dealerAt(seed: number, leg: number): DealerPerson[] {
  const rng = stream(seed, 'dealer'), legs = shuffled(rng, Array.from({ length: DEALER.last - DEALER.first + 1 }, (_, i) => DEALER.first + i)).slice(0, rng() < .5 ? 1 : 2), visit = legs.indexOf(leg);
  if (visit < 0) return [];
  const names = shuffled(stream(seed, 'names'), NAMES).slice(LEGS * STRANGERS).slice(visit * DEALER.people, (visit + 1) * DEALER.people);
  const all = shuffled(stream(seed, 'pasts'), PASTS.None), own = stream(seed, `dealer:${leg}`), skilled = pick(own, ['None', 'None', 'Gunner', 'Mender', 'Witch-touched'] as Trait[]);
  return names.map((name, i) => {
    const trait = i ? skilled : 'None', line = trait === 'None' ? all[visit * DEALER.people + i] : pick(own, PASTS[trait]);
    return { id: `${leg}:dealer:${i}`, price: between(own, DEALER.low, DEALER.high) + (trait === 'None' ? 0 : DEALER.skilled), person: { id: strangerId(name), name, trait, health: between(own, 9, 15) * 5, morale: between(own, 5, 9) * 5, line } };
  });
}
